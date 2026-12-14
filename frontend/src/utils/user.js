export function getDisplayName(user, profile) {
  const fullName =
    profile?.full_name?.trim() || user?.user_metadata?.full_name?.trim();
  if (fullName) return fullName;

  const emailName = user?.email?.split("@")[0];
  return emailName || "Student";
}

export function getInitials(user, profile) {
  const name = getDisplayName(user, profile);
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}
