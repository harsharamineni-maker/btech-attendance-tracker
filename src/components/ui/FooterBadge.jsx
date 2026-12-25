export default function FooterBadge({ className = '' }) {
  return (
    <footer className={`relative z-10 w-full py-6 text-center mt-auto ${className}`}>
      <span className="inline-block text-[11px] font-sans font-medium tracking-[0.06em] text-[#7A7E6E]/80 dark:text-[#8E9782]/80 hover:text-[#4F5D2F] dark:hover:text-[#9AC062] transition-colors cursor-default select-none">
        By 061
      </span>
    </footer>
  );
}
