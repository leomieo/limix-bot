export function commonRoomSection(members: readonly { section?: string }[]): string | undefined {
  const section = members[0]?.section;
  return section && members.every((member) => member.section === section) ? section : undefined;
}
