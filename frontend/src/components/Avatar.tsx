import type { User } from "@/types"

const SIZES = {
  sm: "w-6 h-6 text-[10px]",
  md: "w-8 h-8 text-xs",
  lg: "w-10 h-10 text-sm",
}

export default function Avatar({
  user,
  size = "md",
  className = "",
}: {
  user: User
  size?: keyof typeof SIZES
  className?: string
}) {
  const label = user.display_name || user.username

  return (
    <span
      title={user.role ? `${label} — ${user.role}` : label}
      style={{ backgroundColor: user.color || "#3f3f46" }}
      className={`${SIZES[size]} ${className} inline-flex items-center justify-center rounded-full
        font-semibold text-white border border-background shrink-0 ${user.active ? "" : "opacity-40"}`}
    >
      {user.initials || label.slice(0, 2).toUpperCase()}
    </span>
  )
}

export function AvatarStack({ users, max = 4 }: { users: User[]; max?: number }) {
  if (!users.length) {
    return <span className="text-xs text-muted-foreground/60 italic">Unassigned</span>
  }

  const shown = users.slice(0, max)
  const overflow = users.length - shown.length

  return (
    <span className="flex items-center -space-x-1.5">
      {shown.map((u) => (
        <Avatar key={u.id} user={u} size="sm" />
      ))}
      {overflow > 0 && (
        <span className="w-6 h-6 inline-flex items-center justify-center rounded-full bg-secondary
          border border-background text-[10px] font-semibold text-muted-foreground">
          +{overflow}
        </span>
      )}
    </span>
  )
}
