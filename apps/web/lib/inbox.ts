export type InboxItem = {
  id: string;
  type: 'message' | 'status' | 'new_report';
  reportId: string;
  reportType: string;
  title: string;
  body: string;
  href: string;
  at: string;
  read: boolean;
};

const MAX = 60;

function keyFor(scope: 'parent' | 'staff', userKey: string) {
  return `signaleo_inbox_${scope}_${userKey}`;
}

export const inboxStore = {
  list(scope: 'parent' | 'staff', userKey: string): InboxItem[] {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(keyFor(scope, userKey));
      return raw ? (JSON.parse(raw) as InboxItem[]) : [];
    } catch {
      return [];
    }
  },

  save(scope: 'parent' | 'staff', userKey: string, items: InboxItem[]) {
    localStorage.setItem(keyFor(scope, userKey), JSON.stringify(items.slice(0, MAX)));
  },

  push(
    scope: 'parent' | 'staff',
    userKey: string,
    item: Omit<InboxItem, 'id' | 'read'>,
  ): InboxItem {
    const full: InboxItem = {
      ...item,
      id: `${item.type}-${item.reportId}-${item.at}-${Math.random().toString(36).slice(2, 7)}`,
      read: false,
    };
    const next = [full, ...this.list(scope, userKey)].slice(0, MAX);
    this.save(scope, userKey, next);
    window.dispatchEvent(new CustomEvent('signaleo:inbox', { detail: { scope } }));
    return full;
  },

  markRead(scope: 'parent' | 'staff', userKey: string, id?: string) {
    const items = this.list(scope, userKey).map((it) =>
      !id || it.id === id ? { ...it, read: true } : it,
    );
    this.save(scope, userKey, items);
    window.dispatchEvent(new CustomEvent('signaleo:inbox', { detail: { scope } }));
  },

  /** Marque lues toutes les notifs liées à un dossier (arrivée sur la page). */
  markReportRead(scope: 'parent' | 'staff', userKey: string, reportId: string) {
    let changed = false;
    const items = this.list(scope, userKey).map((it) => {
      if (it.reportId === reportId && !it.read) {
        changed = true;
        return { ...it, read: true };
      }
      return it;
    });
    if (!changed) return;
    this.save(scope, userKey, items);
    window.dispatchEvent(new CustomEvent('signaleo:inbox', { detail: { scope } }));
  },

  markAllRead(scope: 'parent' | 'staff', userKey: string) {
    this.markRead(scope, userKey);
  },

  unread(scope: 'parent' | 'staff', userKey: string) {
    return this.list(scope, userKey).filter((i) => !i.read).length;
  },
};
