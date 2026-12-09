import type {
  ReleaseRecord,
  SyncStatusSummary,
  TelegramStatusSummary,
  TranslatedReleaseNotes,
} from '../shared/types.ts';
import { ReleaseDatabase } from './db.ts';
import { translateReleaseNotesToRussian } from './releaseTranslator.ts';
import {
  escapeTelegramHtml,
  formatIsoDateRussian,
  formatTelegramReleaseMessage,
  parseTelegramCommand,
  type TelegramNotificationEvent,
} from './telegramFormatter.ts';

interface TelegramApiResponse<T> {
  ok: boolean;
  result?: T;
  description?: string;
  error_code?: number;
}

interface TelegramUser {
  id: number;
  is_bot: boolean;
  username?: string;
  first_name?: string;
}

interface TelegramUpdate {
  update_id: number;
  message?: {
    message_id: number;
    text?: string;
    chat: {
      id: number;
      type: string;
      username?: string;
      first_name?: string;
      title?: string;
    };
  };
  my_chat_member?: {
    chat: {
      id: number;
      type: string;
      username?: string;
      first_name?: string;
      title?: string;
    };
    new_chat_member?: {
      status?: string;
    };
  };
}

export interface TelegramServiceDeps {
  botToken?: string;
  envChatIds?: string;
  appUrl?: string;
  translateNotes?: (
    version: string,
    notes: NonNullable<ReleaseRecord['notes']>
  ) => Promise<TranslatedReleaseNotes | null>;
  fetchFn?: typeof fetch;
}

export class TelegramService {
  private readonly db: ReleaseDatabase;
  private readonly deps: TelegramServiceDeps;
  private pollingActive = false;
  private pollAbortController: AbortController | null = null;
  private isPolling = false;

  constructor(db: ReleaseDatabase, deps: TelegramServiceDeps = {}) {
    this.db = db;
    this.deps = deps;
  }

  private getBotToken(): string {
    return (this.deps.botToken ?? process.env.TELEGRAM_BOT_TOKEN ?? '').trim();
  }

  private getEnvChatIds(): string[] {
    const raw = (this.deps.envChatIds ?? process.env.TELEGRAM_CHAT_ID ?? '').trim();
    if (!raw) return [];
    return raw
      .split(',')
      .map((s) => s.trim())
      .filter((s) => /^-?\d+$/.test(s));
  }

  private getAppUrl(): string | null {
    const raw = (this.deps.appUrl ?? process.env.APP_URL ?? '').trim();
    if (!raw || raw === 'MY_APP_URL') return null;
    return raw;
  }

  public isConfigured(): boolean {
    return this.getBotToken().length > 0;
  }

  private sleepAbortController: AbortController | null = null;
  private conflictNotified = false;

  public isPollingEnabled(): boolean {
    const raw = (process.env.TELEGRAM_POLLING ?? '').trim().toLowerCase();
    return raw !== 'false' && raw !== '0' && raw !== 'no';
  }

  public startPolling(getStatusFn: () => SyncStatusSummary): void {
    if (this.pollingActive || !this.isConfigured() || !this.isPollingEnabled()) {
      return;
    }

    this.pollingActive = true;
    this.conflictNotified = false;
    void this.verifyBot();
    void this.runLongPollLoop(getStatusFn);
  }

  public stopPolling(): void {
    this.pollingActive = false;
    if (this.pollAbortController) {
      this.pollAbortController.abort();
      this.pollAbortController = null;
    }
    if (this.sleepAbortController) {
      this.sleepAbortController.abort();
      this.sleepAbortController = null;
    }
  }

  private async sleepAbortable(ms: number): Promise<void> {
    if (!this.pollingActive || ms <= 0) return;
    const controller = new AbortController();
    this.sleepAbortController = controller;
    await new Promise<void>((resolve) => {
      const timer = setTimeout(resolve, ms);
      controller.signal.addEventListener(
        'abort',
        () => {
          clearTimeout(timer);
          resolve();
        },
        { once: true }
      );
    });
    if (this.sleepAbortController === controller) {
      this.sleepAbortController = null;
    }
  }

  private async runLongPollLoop(
    getStatusFn: () => SyncStatusSummary
  ): Promise<void> {
    // Allow previous process socket to settle cleanly on restart
    if (!this.deps.fetchFn) {
      await this.sleepAbortable(800);
    }

    let conflictStreak = 0;

    while (this.pollingActive && this.isConfigured() && this.isPollingEnabled()) {
      const status = await this.pollUpdates(getStatusFn, 25);
      if (!this.pollingActive) break;

      if (status === -2) {
        conflictStreak += 1;
        const backoffMs = Math.min(300_000, 30_000 * 2 ** (conflictStreak - 1));
        await this.sleepAbortable(backoffMs);
      } else if (status < 0) {
        conflictStreak = 0;
        await this.sleepAbortable(3000);
      } else {
        conflictStreak = 0;
        this.conflictNotified = false;
      }
    }
  }

  private async callTelegramApi<T>(
    method: string,
    body?: Record<string, unknown>,
    options?: { timeoutMs?: number; signal?: AbortSignal }
  ): Promise<TelegramApiResponse<T>> {
    const token = this.getBotToken();
    if (!token) {
      throw new Error('TELEGRAM_BOT_TOKEN is not configured');
    }

    const fetchImpl = this.deps.fetchFn ?? fetch;
    const timeoutSignal = AbortSignal.timeout(options?.timeoutMs ?? 12_000);
    const combinedSignal = options?.signal
      ? AbortSignal.any([timeoutSignal, options.signal])
      : timeoutSignal;

    const response = await fetchImpl(
      `https://api.telegram.org/bot${token}/${method}`,
      {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: combinedSignal,
      }
    );

    const data = (await response.json()) as TelegramApiResponse<T>;
    if (!response.ok || !data.ok) {
      const code = data.error_code ?? response.status;
      const desc = data.description || response.statusText || 'Telegram API error';
      throw new Error(`Telegram ${method} (${code}): ${desc}`);
    }
    return data;
  }

  public async verifyBot(): Promise<string | null> {
    if (!this.isConfigured()) return null;
    try {
      const res = await this.callTelegramApi<TelegramUser>('getMe');
      const username = res.result?.username ?? null;
      if (username) {
        this.db.setMeta('telegram_bot_username', username);
      }
      this.db.setMeta('telegram_last_error', '');
      return username;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      this.db.setMeta('telegram_last_error', msg);
      console.warn('[Telegram] verifyBot failed:', msg);
      return null;
    }
  }

  public async pollUpdates(
    getStatusFn?: () => SyncStatusSummary,
    longPollSeconds: number = 0
  ): Promise<number> {
    if (!this.isConfigured() || this.isPolling) return 0;
    this.isPolling = true;
    const abortController = new AbortController();
    this.pollAbortController = abortController;
    let processed = 0;

    try {
      const lastOffsetRaw = this.db.getMeta('telegram_update_offset');
      const offset = lastOffsetRaw ? Number(lastOffsetRaw) + 1 : undefined;

      const res = await this.callTelegramApi<TelegramUpdate[]>(
        'getUpdates',
        {
          ...(offset !== undefined && Number.isFinite(offset) ? { offset } : {}),
          timeout: longPollSeconds,
          allowed_updates: ['message', 'my_chat_member'],
        },
        {
          timeoutMs: (longPollSeconds + 10) * 1000,
          signal: abortController.signal,
        }
      );

      const updates = res.result ?? [];
      let maxUpdateId = lastOffsetRaw ? Number(lastOffsetRaw) : 0;

      for (const upd of updates) {
        if (upd.update_id > maxUpdateId) {
          maxUpdateId = upd.update_id;
        }

        if (upd.my_chat_member) {
          const chatId = String(upd.my_chat_member.chat.id);
          const status = upd.my_chat_member.new_chat_member?.status;
          if (status === 'kicked' || status === 'left') {
            this.db.deactivateTelegramSubscriber(chatId);
          } else if (status === 'member' || status === 'administrator') {
            this.db.upsertTelegramSubscriber({
              chatId,
              username: upd.my_chat_member.chat.username ?? null,
              firstName:
                upd.my_chat_member.chat.first_name ??
                upd.my_chat_member.chat.title ??
                null,
              chatType: upd.my_chat_member.chat.type,
            });
          }
          processed += 1;
        }

        const msg = upd.message;
        if (!msg) continue;

        const chatId = String(msg.chat.id);
        const cmd = parseTelegramCommand(msg.text);

        if (cmd === 'start') {
          this.db.upsertTelegramSubscriber({
            chatId,
            username: msg.chat.username ?? null,
            firstName: msg.chat.first_name ?? msg.chat.title ?? null,
            chatType: msg.chat.type,
          });
          const statusSummary = getStatusFn?.();
          await this.sendWelcomeMessage(chatId, statusSummary);
          processed += 1;
        } else if (cmd === 'stop') {
          this.db.deactivateTelegramSubscriber(chatId);
          await this.sendSimpleHtml(
            chatId,
            '🔕 Уведомления отключены. Чтобы снова подписаться на релизы Rust, отправьте /start.'
          );
          processed += 1;
        } else if (cmd === 'status' || cmd === 'help') {
          const statusSummary = getStatusFn?.();
          await this.sendStatusMessage(chatId, statusSummary);
          processed += 1;
        }
      }

      if (updates.length > 0 && Number.isFinite(maxUpdateId)) {
        this.db.setMeta('telegram_update_offset', String(maxUpdateId));
      }
      this.db.setMeta('telegram_last_error', '');
    } catch (err) {
      if (abortController.signal.aborted) {
        return processed;
      }
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('(409)')) {
        if (!this.conflictNotified) {
          this.conflictNotified = true;
          console.info(
            '[Telegram] Another instance is already polling getUpdates; backing off gracefully.'
          );
        }
        this.db.setMeta('telegram_last_error', '');
        return -2;
      }
      this.db.setMeta('telegram_last_error', msg);
      console.warn('[Telegram] pollUpdates failed:', msg);
      return -1;
    } finally {
      if (this.pollAbortController === abortController) {
        this.pollAbortController = null;
      }
      this.isPolling = false;
    }

    return processed;
  }

  private async sendWelcomeMessage(
    chatId: string,
    status?: SyncStatusSummary
  ): Promise<void> {
    const lines = [
      '🦀 <b>Подписка на Rust Release Tracker оформлена!</b>',
      '',
      'Бот автоматически проверяет официальные каналы каждые 30 минут и присылает уведомления на русском языке:',
      '• выход новой версии <b>Stable</b> (с разбором изменений из <code>RELEASES.md</code>);',
      '• переход ветки <b>Beta → Stable</b>;',
      '• появление новых сборок <b>Beta</b> (Nightly исключены).',
    ];

    if (status?.currentStable || status?.currentBeta) {
      lines.push('');
      if (status.currentStable) {
        lines.push(
          `<b>Текущий Stable:</b> <code>${escapeTelegramHtml(status.currentStable)}</code> (${escapeTelegramHtml(formatIsoDateRussian(status.currentStableDate))})`
        );
      }
      if (status.currentBeta) {
        lines.push(
          `<b>Текущая Beta:</b> <code>${escapeTelegramHtml(status.currentBeta)}</code>`
        );
      }
    }

    lines.push('');
    lines.push('Команды: /status — текущие версии · /stop — отписаться');
    await this.sendSimpleHtml(chatId, lines.join('\n'));
  }

  private async sendStatusMessage(
    chatId: string,
    status?: SyncStatusSummary
  ): Promise<void> {
    const lines = ['📊 <b>Актуальное состояние Rust Release Tracker</b>', ''];
    if (status?.currentStable) {
      lines.push(
        `<b>Stable:</b> <code>${escapeTelegramHtml(status.currentStable)}</code> от ${escapeTelegramHtml(formatIsoDateRussian(status.currentStableDate))}`
      );
    }
    if (status?.currentBeta) {
      lines.push(
        `<b>Beta:</b> <code>${escapeTelegramHtml(status.currentBeta)}</code> (переход в Stable: ${escapeTelegramHtml(formatIsoDateRussian(status.nextStableScheduleDate))})`
      );
    }
    lines.push('');
    lines.push('Команды: /start — включить уведомления · /stop — отключить');
    await this.sendSimpleHtml(chatId, lines.join('\n'));
  }

  private async sendSimpleHtml(chatId: string, html: string): Promise<void> {
    try {
      await this.callTelegramApi('sendMessage', {
        chat_id: chatId,
        text: html,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('(403)')) {
        this.db.deactivateTelegramSubscriber(chatId);
      }
      console.warn('[Telegram] sendSimpleHtml failed:', msg);
    }
  }

  public async notifyRelease(
    release: ReleaseRecord,
    eventType: TelegramNotificationEvent
  ): Promise<{ sentCount: number; skippedReason?: string }> {
    if (!this.isConfigured()) {
      return { sentCount: 0, skippedReason: 'token_not_configured' };
    }

    // Deduplicate against already notified version for this release record
    const alreadyNotified = this.db.getLastNotifiedVersion(release.baseVersion);
    if (alreadyNotified === release.version) {
      return { sentCount: 0, skippedReason: 'already_notified' };
    }

    // Pick up any recent /start subscribers only when background long-polling isn't active
    if (!this.pollingActive) {
      await this.pollUpdates(undefined, 0);
    }

    const targetChats = new Set<string>([
      ...this.getEnvChatIds(),
      ...this.db.getActiveTelegramChatIds(),
    ]);

    if (targetChats.size === 0) {
      return { sentCount: 0, skippedReason: 'no_subscribers' };
    }

    let translatedNotes: TranslatedReleaseNotes | null = null;
    if (eventType !== 'new_beta' && release.notes) {
      translatedNotes = this.db.getTranslatedNotes(release.baseVersion);
      if (!translatedNotes) {
        const translator =
          this.deps.translateNotes ?? translateReleaseNotesToRussian;
        translatedNotes = await translator(release.version, release.notes);
        if (translatedNotes) {
          this.db.saveTranslatedNotes(release.baseVersion, translatedNotes);
        }
      }
    }

    const messageHtml = formatTelegramReleaseMessage({
      release,
      eventType,
      translatedNotes,
      appUrl: this.getAppUrl(),
    });

    let sentCount = 0;
    let lastSendError: string | null = null;

    for (const chatId of targetChats) {
      try {
        await this.callTelegramApi('sendMessage', {
          chat_id: chatId,
          text: messageHtml,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
        });
        sentCount += 1;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        lastSendError = msg;
        if (msg.includes('(403)')) {
          this.db.deactivateTelegramSubscriber(chatId);
        }
        console.warn(`[Telegram] Failed to send to chat ${chatId}:`, msg);
      }
    }

    if (sentCount > 0) {
      this.db.markReleaseNotified(release.baseVersion, release.version);
      this.db.setMeta('telegram_last_sent_at', new Date().toISOString());
      this.db.setMeta('telegram_last_error', '');
    } else if (lastSendError) {
      this.db.setMeta('telegram_last_error', lastSendError);
    }

    return { sentCount };
  }

  public getStatusSummary(): TelegramStatusSummary {
    return {
      configured: this.isConfigured(),
      botUsername: this.db.getMeta('telegram_bot_username'),
      subscribersCount: this.db.getActiveTelegramSubscribersCount(),
      hasEnvChatId: this.getEnvChatIds().length > 0,
      lastSentAt: this.db.getMeta('telegram_last_sent_at'),
      lastError: this.db.getMeta('telegram_last_error') || null,
    };
  }
}
