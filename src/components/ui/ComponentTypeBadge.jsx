/**
 * Compact badge distinguishing Lecture, Lab (Practical), and Tutorial components
 * across Dashboard, Today's Schedule, What-If Simulator, and Calendar Day Inspector.
 */
export default function ComponentTypeBadge({ type = 'Lecture', compact = false, weight = null }) {
  const norm = String(type || 'Lecture').toLowerCase();
  const isLab = norm === 'lab' || norm === 'practical';
  const isTutorial = norm === 'tutorial';

  const label = compact
    ? isLab
      ? 'Lab'
      : isTutorial
      ? 'Tut'
      : 'Lec'
    : isLab
    ? 'Lab'
    : isTutorial
    ? 'Tutorial'
    : 'Lecture';

  const toneClass = isLab
    ? 'brass-pill-light'
    : isTutorial
    ? 'bg-[#5C6152]/13 text-[#3E4537] border-[#5C6152]/28 dark:text-[#C5CCC0] dark:border-white/[0.14]'
    : 'bg-[#4F5D2F]/11 text-[#3A4620] border-[#4F5D2F]/25 dark:bg-[#8FB359]/14 dark:text-[#C8E89A] dark:border-[#8FB359]/25';

  return (
    <span
      className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md border leading-none whitespace-nowrap ${toneClass}`}
    >
      <span>{label}</span>
      {isLab && weight && Number(weight) > 1 && (
        <span className="font-mono-num opacity-85">{weight}h</span>
      )}
    </span>
  );
}
