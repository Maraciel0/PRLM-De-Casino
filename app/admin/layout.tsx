export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-4">
      <nav className="flex flex-wrap gap-3 text-sm text-neutral-400">
        <a href="/admin">Treasury</a>
        <a href="/admin/users">Users</a>
        <a href="/admin/verification">Tags</a>
        <a href="/moderation">Moderation</a>
        <a href="/admin/deposits">Deposits</a>
        <a href="/admin/withdrawals">Withdrawals</a>
        <a href="/admin/record">Record transfer</a>
        <a href="/admin/passwords">Passwords</a>
        <a href="/admin/announcements">Notices</a>
        <a href="/admin/content">Page text</a>
        <a href="/admin/horses">Horses</a>
        <a href="/admin/settings">Settings</a>
      </nav>
      {children}
    </div>
  );
}
