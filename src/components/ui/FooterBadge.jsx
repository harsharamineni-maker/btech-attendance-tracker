export default function FooterBadge({ className = '' }) {
  return (
    <footer className={`relative z-10 w-full py-5 text-center mt-auto ${className}`}>
      <span className="inline-block text-xs font-mono-num tracking-widest text-[#7A7E6E] hover:text-[#4F5D2F] transition-colors cursor-default select-none">
        By 061
      </span>
    </footer>
  );
}
