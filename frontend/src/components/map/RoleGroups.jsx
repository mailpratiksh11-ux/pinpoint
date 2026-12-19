import OptionButton from "./OptionButton.jsx";

/**
 * Role families under collapsible group headings, each group with an "All"
 * option. Groups the person opened stay open while the counts update.
 */
export default function RoleGroups({ meta, roles, counts, openGroups, setOpenGroups, onChange }) {
  if (!meta) return null;

  const groups = meta.roleGroups?.length ? meta.roleGroups : [{ id: "all", name: "Roles" }];
  const roleCounts = counts ?? {};
  const n = (id) => roleCounts[id] ?? 0;

  const setOpen = (id, open) => {
    setOpenGroups((prev) => {
      if (prev.has(id) === open) return prev;
      const next = new Set(prev);
      if (open) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const toggle = (id, families) => {
    if (id.startsWith("group:")) {
      const ids = families.map((family) => family.id);
      const all = ids.every((family) => roles.includes(family));
      // One click clears a fully chosen group, otherwise it fills the gaps.
      onChange(all ? roles.filter((role) => !ids.includes(role)) : [...new Set([...roles, ...ids])]);
      return;
    }
    onChange(roles.includes(id) ? roles.filter((role) => role !== id) : [...roles, id]);
  };

  return groups.map((group) => {
    const families = meta.roles.filter((role) => (role.group ?? "all") === group.id);
    if (!families.length) return null;

    const groupTotal = families.reduce((sum, family) => sum + n(family.id), 0);
    const chosen = families.filter((family) => roles.includes(family.id)).length;
    const all = chosen === families.length;
    const open = openGroups.has(group.id) || chosen > 0;

    const rows = [];
    if (families.length > 1) {
      rows.push({
        id: `group:${group.id}`,
        label: `All ${group.name.toLowerCase()}`,
        selected: all,
        count: groupTotal,
        group: true,
      });
    }
    for (const family of families) {
      rows.push({ id: family.id, label: family.name, selected: roles.includes(family.id), count: n(family.id) });
    }

    return (
      <details
        key={group.id}
        className="role-group"
        data-group={group.id}
        open={open}
        onToggle={(event) => setOpen(group.id, event.currentTarget.open)}
      >
        <summary>
          <span className="label">
            {group.name}
            {chosen > 0 && <span className="badge"> {chosen}</span>}
          </span>
          <span className="count">{groupTotal.toLocaleString()}</span>
        </summary>
        <div className="options">
          {rows.map((row) => (
            <OptionButton
              key={row.id}
              id={row.id}
              label={row.label}
              value={row.count}
              selected={row.selected}
              multi
              group={row.group}
              onClick={() => toggle(row.id, families)}
            />
          ))}
        </div>
      </details>
    );
  });
}
