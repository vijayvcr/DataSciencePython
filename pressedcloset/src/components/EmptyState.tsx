export function EmptyState({ title, body, action }: { title: string; body: string; action?: React.ReactNode }) {
  return (
    <div className="card p-6 text-center">
      <h2 className="font-[family-name:var(--font-display)] text-2xl">{title}</h2>
      <p className="mt-2 muted">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}
