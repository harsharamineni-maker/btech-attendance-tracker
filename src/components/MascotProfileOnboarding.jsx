import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CalendarDays,
  CheckCircle2,
  GraduationCap,
  LogOut,
  Sparkles,
} from 'lucide-react';
import AntigravityDotsCanvas from './three/AntigravityDotsCanvas';
import AmbientLightPools from './ui/AmbientLightPools';
import FooterBadge from './ui/FooterBadge';
import ComponentTypeBadge from './ui/ComponentTypeBadge';
import {
  extractFirstName,
  getAllMascotStickers,
  getMascotSrc,
} from '../data/mascotBondData';
import {
  buildVnitSchedule,
  getBatchOptionsForBranch,
  getBranchMeta,
  VNIT_S2027_BRANCHES,
} from '../data/vnitS2027Preset';

const COMPANION_CARDS = [
  {
    id: 'girl',
    title: 'Playful Classmate',
    quote: "Drop your timetable and let me guard your 75%—just don't make me wait~",
    idleSrc: '/mascot/wave.png',
    selectedSrc: '/mascot/wink.png',
  },
  {
    id: 'boy',
    title: 'Back-Row Partner',
    quote: "Saved you a seat already—let's keep your 75% safe and skip smart~",
    idleSrc: '/mascot/boy/wave.png',
    selectedSrc: '/mascot/boy/wink.png',
  },
];

const BRANCH_CHIPS = ['CSE', 'ECE', 'AI & ML', 'IT', 'EEE', 'ME', 'Civil', 'CSD', 'Other'];
const YEAR_OPTIONS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

const CELEBRATION_HEARTS = [
  { left: '14%', top: '34%', hx: '-10px', hx2: '-16px', delay: '0ms', size: 12, color: '#D96B84' },
  { left: '78%', top: '26%', hx: '10px', hx2: '16px', delay: '90ms', size: 13, color: '#E8859A' },
  { left: '34%', top: '14%', hx: '-4px', hx2: '-10px', delay: '160ms', size: 11, color: '#C76B7E' },
  { left: '84%', top: '54%', hx: '8px', hx2: '14px', delay: '220ms', size: 11, color: '#D96B84' },
  { left: '54%', top: '12%', hx: '6px', hx2: '10px', delay: '130ms', size: 12, color: '#D99B26' },
];

function HeartBurst() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-visible">
      {CELEBRATION_HEARTS.map((h, idx) => (
        <svg
          key={idx}
          viewBox="0 0 24 24"
          width={h.size}
          height={h.size}
          fill={h.color}
          style={{
            position: 'absolute',
            left: h.left,
            top: h.top,
            animationDelay: h.delay,
            '--hx': h.hx,
            '--hx2': h.hx2,
          }}
          className="tour-heart-particle"
        >
          <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
        </svg>
      ))}
    </div>
  );
}

export default function MascotProfileOnboarding({
  initialProfile = {},
  user = null,
  onComplete,
  onSignOut = null,
}) {
  const safeProfile = initialProfile || {};
  const defaultGoogleName = (safeProfile.name || user?.displayName || '').trim();
  const initialIsVnit = safeProfile.college === 'VNIT Nagpur';
  const initialIsOther = Boolean(safeProfile.college && safeProfile.college !== 'VNIT Nagpur');

  // Step 0: Choose Companion -> Step 1: Name -> Step 2: College -> Step 3: Year -> Step 4: Branch & Batch -> Step 5: VNIT Preview
  const [step, setStep] = useState(0);
  const [companionId, setCompanionId] = useState('girl');
  const [choicePopKey, setChoicePopKey] = useState(0);
  const [name, setName] = useState(defaultGoogleName);
  const [hasEditedName, setHasEditedName] = useState(false);

  const [collegeChoice, setCollegeChoice] = useState(
    initialIsVnit ? 'vnit' : initialIsOther ? 'other' : ''
  );
  const [customCollege, setCustomCollege] = useState(initialIsOther ? safeProfile.college : '');
  const [year, setYear] = useState(safeProfile.year || '');

  // General Branch state (Other College or 2nd-4th Year)
  const [branch, setBranch] = useState(safeProfile.branch || '');

  // VNIT 1st-Year Branch + Paired Batch state
  const [vnitBranch, setVnitBranch] = useState(
    getBranchMeta(safeProfile.branch) ? safeProfile.branch : ''
  );
  const [vnitBatch, setVnitBatch] = useState(
    safeProfile.batch ? Number(safeProfile.batch) || 1 : null
  );
  const [electiveName, setElectiveName] = useState(safeProfile.electiveName || '');
  const [celebrating, setCelebrating] = useState(false);

  const branchInputRef = useRef(null);
  const collegeInputRef = useRef(null);
  const handoffTimerRef = useRef(null);

  useEffect(() => {
    [
      '/mascot/wave.png',
      '/mascot/wink.png',
      '/mascot/boy/wave.png',
      '/mascot/boy/wink.png',
      ...getAllMascotStickers(companionId),
    ].forEach((src) => {
      const img = new Image();
      img.src = src;
      img.decode?.().catch(() => {});
    });
    return () => {
      if (handoffTimerRef.current) clearTimeout(handoffTimerRef.current);
    };
  }, [companionId]);

  const firstName = extractFirstName(name, user?.displayName);
  const trimmedName = name.trim();
  const trimmedCustomCollege = customCollege.trim();
  const resolvedCollege =
    collegeChoice === 'vnit' ? 'VNIT Nagpur' : collegeChoice === 'other' ? trimmedCustomCollege : '';
  const trimmedYear = year.trim();
  const trimmedBranch = branch.trim();
  const isVnitFirstYear = collegeChoice === 'vnit' && trimmedYear === '1st Year';

  const vnitBranchMeta = useMemo(() => getBranchMeta(vnitBranch), [vnitBranch]);
  const vnitBatchOptions = useMemo(
    () => (vnitBranch ? getBatchOptionsForBranch(vnitBranch) : []),
    [vnitBranch]
  );

  const vnitPreviewSchedule = useMemo(() => {
    if (!isVnitFirstYear || !vnitBranch || !vnitBatch) return null;
    try {
      return buildVnitSchedule({
        branch: vnitBranch,
        batchNumber: vnitBatch,
        electiveName,
      });
    } catch {
      return null;
    }
  }, [isVnitFirstYear, vnitBranch, vnitBatch, electiveName]);

  const groupedPreviewSubjects = useMemo(() => {
    if (!vnitPreviewSchedule) return { lectures: [], labs: [], tutorials: [] };
    return {
      lectures: vnitPreviewSchedule.subjects.filter((s) => s.componentType === 'lecture'),
      labs: vnitPreviewSchedule.subjects.filter((s) => s.componentType === 'lab'),
      tutorials: vnitPreviewSchedule.subjects.filter((s) => s.componentType === 'tutorial'),
    };
  }, [vnitPreviewSchedule]);

  const totalSteps = isVnitFirstYear ? 5 : 4;

  const rawMascotFile = celebrating
    ? 'kiss.png'
    : step === 1
    ? hasEditedName
      ? 'blush_peek.png'
      : 'wave.png'
    : step === 2
    ? 'smirk.png'
    : step === 3
    ? 'beckon.png'
    : step === 4
    ? 'starry.png'
    : 'heart.png';
  const activeMascot = getMascotSrc(companionId, rawMascotFile);

  const activePrompt = celebrating
    ? companionId === 'boy'
      ? `Locked in, ${firstName}~ Everything's ready—let's keep that 75% safe together!`
      : `Locked in, ${firstName}~ Everything's ready—let's keep that 75% glowing!`
    : step === 1
    ? companionId === 'boy'
      ? "Wait—before we dive in, tell me what to call you~ I already saved the seat right next to mine."
      : "Wait—before I show you anything, tell me what I should call you~ I want your name to sound good when I'm teasing you."
    : step === 2
    ? companionId === 'boy'
      ? `Ooh, ${firstName}... good ring to it. Are you at VNIT Nagpur, or another campus?`
      : `Ooh, ${firstName}... I like that already. Tell me—are you from VNIT Nagpur, or somewhere else?`
    : step === 3
    ? `Got it, ${firstName}. Which year are we surviving together?`
    : step === 4
    ? isVnitFirstYear
      ? companionId === 'boy'
        ? `VNIT 1st Year?! Easy, ${firstName}—I already pulled up your full Summer 2027 calendar and timetable. Pick your branch & batch!`
        : `VNIT 1st Year?! Lucky you, ${firstName}—I already memorized your entire Summer 2027 calendar and timetable. Pick your branch and batch below!`
      : `Nice, ${firstName}! Pick your branch so I know what schedule we're working with next.`
    : companionId === 'boy'
    ? `Sorted your whole semester in seconds, ${firstName}~ Lectures, Labs, and Tutorials all tracked separately for 75%. Ready?`
    : `Look how fast I put your whole semester together, ${firstName}~ Lectures, Labs, and Tutorials all tracked separately for 75%. Ready to lock it in?`;

  const progressPct = celebrating
    ? 100
    : step === 0
    ? 10
    : Math.round((step / totalSteps) * 100);

  const handleSelectVnitBranch = (code) => {
    setVnitBranch(code);
    const meta = getBranchMeta(code);
    if (meta?.batchCount === 1) {
      setVnitBatch(1);
    } else if (vnitBatch && meta && vnitBatch > meta.batchCount) {
      setVnitBatch(null);
    } else if (!vnitBatch || !getBranchMeta(vnitBranch)) {
      setVnitBatch(null);
    }
  };

  const handleBranchChipClick = (chip) => {
    if (chip === 'Other') {
      if (BRANCH_CHIPS.includes(branch) && branch !== 'Other') {
        setBranch('');
      }
      branchInputRef.current?.focus();
    } else {
      setBranch(chip);
    }
  };

  const handleFinishStandardUpload = (branchOverride = null) => {
    const finalBranch = branchOverride || trimmedBranch || vnitBranch;
    if (celebrating || !trimmedName || !finalBranch || !trimmedYear || !resolvedCollege) return;
    setCelebrating(true);
    handoffTimerRef.current = window.setTimeout(() => {
      onComplete?.({
        name: trimmedName,
        college: resolvedCollege,
        year: trimmedYear,
        branch: finalBranch,
        section: vnitPreviewSchedule?.meta?.section || '',
        batch: isVnitFirstYear ? vnitBatch : null,
        isVnitS2027: Boolean(isVnitFirstYear),
        electiveName: electiveName.trim(),
        companionId,
        hasSeenCompanionChoice: true,
        completed: true,
      });
    }, 520);
  };

  const handleLockInVnitSchedule = () => {
    if (celebrating || !vnitPreviewSchedule || !trimmedName) return;
    setCelebrating(true);
    handoffTimerRef.current = window.setTimeout(() => {
      onComplete?.({
        name: trimmedName,
        college: 'VNIT Nagpur',
        year: '1st Year',
        branch: vnitBranch,
        section: vnitPreviewSchedule.meta.section,
        batch: vnitPreviewSchedule.meta.batchNumber,
        isVnitS2027: true,
        electiveName: electiveName.trim(),
        companionId,
        hasSeenCompanionChoice: true,
        completed: true,
        presetScheduleState: vnitPreviewSchedule,
      });
    }, 560);
  };

  return (
    <div className="relative min-h-[100dvh] flex flex-col justify-between overflow-x-clip">
      <AmbientLightPools />
      <div className="grain-overlay" />
      <AntigravityDotsCanvas />

      {/* Minimal Header & Smooth Progress Bar */}
      <header className="relative z-10 w-full max-w-4xl mx-auto px-5 sm:px-8 pt-5 sm:pt-7 pb-2">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/icon-192.png"
              alt="Bunkly"
              className="w-7 h-7 sm:w-8 sm:h-8 rounded-full object-cover ring-1 ring-[#3F4F24]/25 shrink-0 select-none"
            />
            <span className="font-display font-medium text-lg sm:text-xl tracking-[-0.025em] text-[#1C2214]">
              Bunkly
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="font-mono-num text-xs font-semibold text-[#3F4F24] px-2.5 py-1 rounded-full glass-liquid-pill">
              {step === 0 ? 'Companion' : `${step} / ${totalSteps}`}
            </span>
            {onSignOut && (
              <button
                type="button"
                onClick={onSignOut}
                className="glass-liquid-pill px-3 py-1.5 rounded-full text-xs font-medium text-[#5C6152] hover:text-[#AE422B] inline-flex items-center gap-1 cursor-pointer"
                title="Sign out"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            )}
          </div>
        </div>

        <div className="mt-3.5 h-1.5 w-full rounded-full bg-[#1C2214]/8 overflow-hidden">
          <div
            style={{ width: `${progressPct}%` }}
            className="h-full rounded-full bg-[#3F4F24] transition-[width] duration-300 ease-out"
          />
        </div>
      </header>

      {/* Main Conversational Card Stage */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 sm:px-8 py-5 sm:py-6">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 mx-auto w-[min(720px,96vw)] h-[440px] rounded-full bg-[radial-gradient(ellipse_at_center,rgba(242,237,228,0.88)_0%,rgba(242,237,228,0.55)_52%,transparent_80%)]"
        />

        <div className="relative z-10 w-full max-w-2xl mx-auto space-y-4">
          {/* Mascot Stage + Speech Card (shown on Steps 1–5 and Celebrating) */}
          {(step >= 1 || celebrating) && (
            <div className="flex flex-col sm:flex-row items-center gap-3 sm:gap-4">
              <div className="relative shrink-0 w-24 h-24 sm:w-28 sm:h-28 flex items-center justify-center">
                {celebrating && <HeartBurst />}
                <div key={activeMascot} className="tour-mascot-pop relative flex items-center justify-center">
                  <img
                    src={activeMascot}
                    alt="Bunkly anime guide"
                    className="tour-mascot-float w-24 h-24 sm:w-28 sm:h-28 object-contain select-none"
                    style={{
                      filter:
                        'drop-shadow(0 2px 0 rgba(255,253,248,0.96)) drop-shadow(0 10px 18px rgba(28,34,20,0.16))',
                    }}
                  />
                </div>
              </div>

              <div className="glass-liquid-chrome rounded-[24px] px-4 py-3.5 sm:px-5 sm:py-4 text-center sm:text-left flex-1 w-full">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.p
                    key={celebrating ? 'celebrating' : `prompt_${companionId}_${step}_${isVnitFirstYear}`}
                    initial={{ opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.2, ease: 'easeOut' }}
                    className="text-sm sm:text-[15px] font-medium text-[#1C2214] leading-snug"
                  >
                    {activePrompt}
                  </motion.p>
                </AnimatePresence>
              </div>
            </div>
          )}

          {/* Interactive Step Question Card */}
          {!celebrating && (
            <motion.div
              layout
              className="glass-liquid-modal rounded-[26px] p-5 sm:p-6 shadow-xl"
            >
              <AnimatePresence mode="wait" initial={false}>
                {/* STEP 0: CHOOSE YOUR CAMPUS COMPANION */}
                {step === 0 && (
                  <motion.div
                    key="profile_step_0_companion"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-5"
                  >
                    <div className="text-center space-y-1.5">
                      <h2 className="font-display text-xl sm:text-2xl font-medium text-[#1C2214] tracking-[-0.02em]">
                        Choose Your Campus Companion
                      </h2>
                      <p className="text-xs sm:text-sm text-[#4A5042] max-w-md mx-auto">
                        Pick who tracks your 75% and keeps you company — you can switch anytime in Settings.
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {COMPANION_CARDS.map((card) => {
                        const isSelected = companionId === card.id;
                        const sprite = isSelected ? card.selectedSrc : card.idleSrc;
                        return (
                          <button
                            key={card.id}
                            type="button"
                            onClick={() => {
                              setCompanionId(card.id);
                              setChoicePopKey((k) => k + 1);
                            }}
                            className={`text-left rounded-[22px] p-4 border-2 transition-all cursor-pointer active:scale-[0.985] flex flex-col items-center text-center gap-3 ${
                              isSelected
                                ? 'border-[#3F4F24] bg-[#3F4F24]/8 shadow-md'
                                : 'glass-liquid-card border-transparent hover:border-[#3F4F24]/30'
                            }`}
                          >
                            <div className="relative h-24 w-24 flex items-center justify-center">
                              <img
                                key={isSelected ? `pop_${card.id}_${choicePopKey}` : `idle_${card.id}`}
                                src={sprite}
                                alt={card.title}
                                className={`w-24 h-24 object-contain select-none ${
                                  isSelected ? 'tour-mascot-pop tour-mascot-float' : ''
                                }`}
                                style={{
                                  filter:
                                    'drop-shadow(0 2px 0 rgba(255,253,248,0.95)) drop-shadow(0 8px 14px rgba(28,34,20,0.14))',
                                }}
                              />
                              {isSelected && (
                                <span className="absolute -top-1 -right-2 px-2 py-0.5 rounded-full bg-[#3F4F24] text-[#FCF9F2] text-[10px] font-semibold">
                                  Picked ✓
                                </span>
                              )}
                            </div>

                            <div className="space-y-1">
                              <p className="font-display text-sm font-medium text-[#1C2214]">
                                {card.title}
                              </p>
                              <p className="text-xs text-[#434A3C] leading-snug italic">
                                “{card.quote}”
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex justify-end pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          try {
                            localStorage.setItem('bunkly_companion_id', companionId);
                            localStorage.setItem('bunkly_companion_prompt_seen', 'true');
                          } catch {
                            // Ignore quota
                          }
                          setStep(1);
                        }}
                        className="glass-jewel-olive w-full sm:w-auto min-h-[46px] px-7 py-2.5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-transform"
                      >
                        <span>Continue</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                )}

                {/* STEP 1: NAME */}
                {step === 1 && (
                  <motion.form
                    key="profile_step_1"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.2 }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (trimmedName.length >= 1) setStep(2);
                    }}
                    className="space-y-4"
                  >
                    <div>
                      <label
                        htmlFor="onboarding-name-input"
                        className="block text-xs font-semibold uppercase tracking-wider text-[#3F4F24] mb-2"
                      >
                        Your Name
                      </label>
                      <input
                        id="onboarding-name-input"
                        type="text"
                        autoFocus
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          if (!hasEditedName) setHasEditedName(true);
                        }}
                        placeholder="Your name or nickname"
                        className="w-full min-h-[48px] px-4 py-3 rounded-2xl glass-liquid-inset border border-[#3F4F24]/20 text-base text-[#1C2214] placeholder:text-[#7A7E6E] focus:outline-none focus:border-[#3F4F24]"
                      />
                    </div>

                    <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => setStep(0)}
                        className="min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold text-[#4A5042] hover:text-[#1C2214] inline-flex items-center justify-center sm:justify-start gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Switch Companion</span>
                      </button>

                      <button
                        type="submit"
                        disabled={trimmedName.length < 1}
                        className="glass-jewel-olive w-full sm:w-auto min-h-[46px] px-6 py-2.5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] transition-transform"
                      >
                        <span>Call Me That</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.form>
                )}

                {/* STEP 2: COLLEGE */}
                {step === 2 && (
                  <motion.form
                    key="profile_step_2"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.2 }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (resolvedCollege.length >= 1) setStep(3);
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-3">
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#3F4F24]">
                        Your College
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <button
                          type="button"
                          onClick={() => setCollegeChoice('vnit')}
                          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer active:scale-[0.98] flex flex-col justify-between gap-2 min-h-[104px] ${
                            collegeChoice === 'vnit'
                              ? 'glass-jewel-olive shadow-md'
                              : 'glass-liquid-inset border-[#3F4F24]/25 text-[#1C2214] hover:border-[#3F4F24]/60'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 font-display font-semibold text-base">
                              <GraduationCap className="w-4 h-4 shrink-0" />
                              VNIT Nagpur
                            </span>
                            {collegeChoice === 'vnit' && (
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                            )}
                          </div>
                          <span
                            className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full w-fit ${
                              collegeChoice === 'vnit'
                                ? 'bg-white/20 text-[#FAF7F0]'
                                : 'bg-[#3F4F24]/12 text-[#2E3B18]'
                            }`}
                          >
                            <Sparkles className="w-3 h-3" />
                            Auto-loads 1st-Year S2027 Timetable
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setCollegeChoice('other');
                            window.setTimeout(() => collegeInputRef.current?.focus(), 60);
                          }}
                          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer active:scale-[0.98] flex flex-col justify-between gap-2 min-h-[104px] ${
                            collegeChoice === 'other'
                              ? 'glass-jewel-olive shadow-md'
                              : 'glass-liquid-pill text-[#1C2214] hover:border-[#3F4F24]/55'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-2 font-display font-semibold text-base">
                              <Building2 className="w-4 h-4 shrink-0" />
                              Other College
                            </span>
                            {collegeChoice === 'other' && (
                              <CheckCircle2 className="w-4 h-4 shrink-0" />
                            )}
                          </div>
                          <span
                            className={`text-xs ${
                              collegeChoice === 'other' ? 'text-[#FAF7F0]/85' : 'text-[#5C6152]'
                            }`}
                          >
                            Upload your own PDF or timetable
                          </span>
                        </button>
                      </div>

                      {collegeChoice === 'other' && (
                        <div className="pt-1">
                          <label
                            htmlFor="onboarding-college-input"
                            className="block text-xs font-semibold text-[#3F4F24] mb-1.5"
                          >
                            College Name
                          </label>
                          <input
                            id="onboarding-college-input"
                            ref={collegeInputRef}
                            type="text"
                            value={customCollege}
                            onChange={(e) => setCustomCollege(e.target.value)}
                            placeholder="Enter your college name"
                            className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl glass-liquid-inset border border-[#3F4F24]/20 text-base text-[#1C2214] placeholder:text-[#7A7E6E] focus:outline-none focus:border-[#3F4F24]"
                          />
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep(1)}
                        className="min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold text-[#4A5042] hover:text-[#1C2214] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </button>

                      <button
                        type="submit"
                        disabled={resolvedCollege.length < 1}
                        className="glass-jewel-olive min-h-[46px] px-6 py-2.5 rounded-full text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] transition-transform"
                      >
                        <span>Next</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.form>
                )}

                {/* STEP 3: YEAR */}
                {step === 3 && (
                  <motion.div
                    key="profile_step_3"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4"
                  >
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#3F4F24] mb-2.5">
                        Current Year
                      </p>
                      <div className="grid grid-cols-2 gap-2.5">
                        {YEAR_OPTIONS.map((yr) => {
                          const active = trimmedYear === yr;
                          return (
                            <button
                              key={yr}
                              type="button"
                              onClick={() => setYear(yr)}
                              className={`min-h-[54px] px-4 py-3 rounded-2xl border text-sm font-semibold flex items-center justify-between gap-2 transition-all cursor-pointer active:scale-[0.98] ${
                                active
                                  ? 'glass-jewel-olive'
                                  : 'glass-liquid-pill text-[#1C2214] hover:border-[#3F4F24]/55'
                              }`}
                            >
                              <span>{yr}</span>
                              {active && <CheckCircle2 className="w-4 h-4 shrink-0" />}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold text-[#4A5042] hover:text-[#1C2214] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </button>

                      <button
                        type="button"
                        disabled={!trimmedYear}
                        onClick={() => setStep(4)}
                        className="glass-jewel-olive min-h-[46px] px-6 py-2.5 rounded-full text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] transition-transform"
                      >
                        <span>Next</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                )}

                {/* STEP 4: VNIT 1ST YEAR BRANCH & BATCH  OR  STANDARD BRANCH */}
                {step === 4 && isVnitFirstYear && (
                  <motion.div
                    key="profile_step_4_vnit"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4"
                  >
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-[#3F4F24] mb-2">
                        Select VNIT Branch (1st Year S2027)
                      </p>
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                        {VNIT_S2027_BRANCHES.map((b) => {
                          const active = vnitBranch === b.code;
                          return (
                            <button
                              key={b.code}
                              type="button"
                              onClick={() => handleSelectVnitBranch(b.code)}
                              title={b.fullName}
                              className={`min-h-[54px] px-2.5 py-2 rounded-2xl border text-left transition-all cursor-pointer active:scale-[0.97] flex flex-col justify-center ${
                                active
                                  ? 'glass-jewel-olive'
                                  : 'glass-liquid-pill text-[#1C2214] hover:border-[#3F4F24]/55'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1 w-full">
                                <span className="font-mono-num text-xs font-bold">{b.code}</span>
                                <span
                                  className={`font-mono-num text-[9px] ${
                                    active ? 'text-[#FAF7F0]/80' : 'text-[#5C6152]'
                                  }`}
                                >
                                  {b.sections.join('/')}
                                </span>
                              </div>
                              <span
                                className={`text-[9px] leading-tight line-clamp-1 mt-0.5 ${
                                  active ? 'text-[#FAF7F0]/85' : 'text-[#5C6152]'
                                }`}
                              >
                                {b.fullName}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {vnitBranchMeta && (
                      <div className="glass-liquid-inset rounded-2xl p-3.5 space-y-2.5 border border-[#3F4F24]/15">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-semibold text-[#1C2214]">
                            {vnitBranchMeta.fullName} ({vnitBranchMeta.code})
                          </p>
                          {vnitBranchMeta.batchCount === 1 && (
                            <span className="px-2.5 py-0.5 rounded-full bg-[#3F4F24]/12 text-[#2E3B18] text-[10px] font-semibold">
                              Single Batch · Auto-Selected
                            </span>
                          )}
                        </div>

                        {vnitBranchMeta.batchCount > 1 && (
                          <div className="space-y-1.5">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#3F4F24]">
                              Pick Your Paired Practical / Tutorial Batch
                            </p>
                            <div
                              className={`grid gap-2 ${
                                vnitBatchOptions.length >= 4
                                  ? 'grid-cols-1 sm:grid-cols-2'
                                  : 'grid-cols-2'
                              }`}
                            >
                              {vnitBatchOptions.map((opt) => {
                                const active = vnitBatch === opt.batch;
                                return (
                                  <button
                                    key={opt.batch}
                                    type="button"
                                    onClick={() => setVnitBatch(opt.batch)}
                                    className={`min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 transition-all cursor-pointer active:scale-[0.98] ${
                                      active
                                        ? 'glass-jewel-olive'
                                        : 'glass-liquid-pill text-[#1C2214] hover:border-[#3F4F24]/55'
                                    }`}
                                  >
                                    <span className="font-mono-num">{opt.label}</span>
                                    {active && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold text-[#4A5042] hover:text-[#1C2214] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </button>

                      <button
                        type="button"
                        disabled={!vnitBranch || !vnitBatch}
                        onClick={() => setStep(5)}
                        className="glass-jewel-olive min-h-[46px] px-6 py-2.5 rounded-full text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] transition-transform"
                      >
                        <span>Preview My Schedule</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.div>
                )}

                {/* STEP 4 (OTHER COLLEGE OR 2ND–4TH YEAR): STANDARD BRANCH -> UPLOAD PDF */}
                {step === 4 && !isVnitFirstYear && (
                  <motion.form
                    key="profile_step_4_other"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.2 }}
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleFinishStandardUpload();
                    }}
                    className="space-y-4"
                  >
                    <div className="space-y-3">
                      <label
                        htmlFor="onboarding-branch-input"
                        className="block text-xs font-semibold uppercase tracking-wider text-[#3F4F24]"
                      >
                        Branch / Department
                      </label>

                      <div className="flex flex-wrap gap-1.5 sm:gap-2">
                        {BRANCH_CHIPS.map((chip) => {
                          const isSelected =
                            chip === 'Other'
                              ? trimmedBranch.length > 0 &&
                                !BRANCH_CHIPS.slice(0, -1).includes(trimmedBranch)
                              : trimmedBranch === chip;
                          return (
                            <button
                              key={chip}
                              type="button"
                              onClick={() => handleBranchChipClick(chip)}
                              className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer active:scale-[0.97] ${
                                isSelected
                                  ? 'glass-jewel-olive'
                                  : 'glass-liquid-pill text-[#1C2214] hover:border-[#3F4F24]/55'
                              }`}
                            >
                              {chip}
                            </button>
                          );
                        })}
                      </div>

                      <input
                        id="onboarding-branch-input"
                        ref={branchInputRef}
                        type="text"
                        value={branch}
                        onChange={(e) => setBranch(e.target.value)}
                        placeholder="Type or customize your branch (e.g., CSE, AI & DS)"
                        className="w-full min-h-[46px] px-4 py-2.5 rounded-2xl glass-liquid-inset border border-[#3F4F24]/20 text-base text-[#1C2214] placeholder:text-[#7A7E6E] focus:outline-none focus:border-[#3F4F24]"
                      />
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep(3)}
                        className="min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold text-[#4A5042] hover:text-[#1C2214] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </button>

                      <button
                        type="submit"
                        disabled={trimmedBranch.length < 1}
                        className="glass-jewel-olive min-h-[46px] px-6 py-2.5 rounded-full text-sm font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.98] transition-transform"
                      >
                        <span>Upload My Schedule</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>
                  </motion.form>
                )}

                {/* STEP 5: VNIT 1ST-YEAR INSTANT SCHEDULE CONFIRMATION */}
                {step === 5 && isVnitFirstYear && vnitPreviewSchedule && (
                  <motion.div
                    key="profile_step_5_vnit_confirm"
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0, x: -12 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-4"
                  >
                    {/* Header + Calendar Strip */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#3F4F24]">
                            VNIT Summer 2027 Ready
                          </p>
                          <h2 className="font-display text-lg font-semibold text-[#1C2214]">
                            {vnitPreviewSchedule.meta.branch} · {vnitPreviewSchedule.meta.batchLabel}
                          </h2>
                        </div>
                        <span className="font-mono-num text-xs font-semibold px-2.5 py-1 rounded-full bg-[#3F4F24]/12 text-[#2E3B18]">
                          {vnitPreviewSchedule.subjects.length} Separate 75% Subjects
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#2E3B18]">
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full glass-liquid-inset">
                          <CalendarDays className="w-3 h-3 text-[#3F4F24]" />
                          Jan 4 – Apr 21, 2027
                        </span>
                        <span className="px-2.5 py-1 rounded-full glass-liquid-inset">
                          Mid-Sem Feb 22 – Mar 2
                        </span>
                        <span className="px-2.5 py-1 rounded-full glass-liquid-inset">
                          5 Working Saturdays
                        </span>
                        <span className="px-2.5 py-1 rounded-full glass-liquid-inset">
                          6 Holidays
                        </span>
                      </div>
                    </div>

                    {/* Grouped Lectures / Labs / Tutorials Breakdown */}
                    <div className="glass-liquid-inset rounded-2xl p-3.5 space-y-3 max-h-[270px] overflow-y-auto">
                      {/* Lectures */}
                      {groupedPreviewSubjects.lectures.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <ComponentTypeBadge type="Lecture" />
                            <span className="font-mono-num text-[11px] font-semibold text-[#4A5042]">
                              {groupedPreviewSubjects.lectures.length} courses
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {groupedPreviewSubjects.lectures.map((sub) => (
                              <span
                                key={sub.id}
                                title={sub.name}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FAF7F0] border border-[#E4DAC7] text-[11px] text-[#1C2214]"
                              >
                                <span className="font-mono-num font-semibold text-[#3F4F24]">
                                  {sub.code}
                                </span>
                                <span className="text-[#5C6152] truncate max-w-[130px]">
                                  {sub.name}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Labs */}
                      {groupedPreviewSubjects.labs.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <ComponentTypeBadge type="Lab" />
                            <span className="font-mono-num text-[11px] font-semibold text-[#4A5042]">
                              {groupedPreviewSubjects.labs.length} labs (
                              {vnitPreviewSchedule.meta.practicalTag} only)
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {groupedPreviewSubjects.labs.map((sub) => (
                              <span
                                key={sub.id}
                                title={sub.name}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FAF7F0] border border-[#C98A2E]/35 text-[11px] text-[#1C2214]"
                              >
                                <span className="font-mono-num font-semibold text-[#8E5B12]">
                                  {sub.code}
                                </span>
                                <span className="text-[#5C6152] truncate max-w-[130px]">
                                  {sub.name}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Tutorials */}
                      {groupedPreviewSubjects.tutorials.length > 0 && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-1.5">
                            <ComponentTypeBadge type="Tutorial" />
                            <span className="font-mono-num text-[11px] font-semibold text-[#4A5042]">
                              {groupedPreviewSubjects.tutorials.length} tutorials (
                              {vnitPreviewSchedule.meta.tutorialTag} only)
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {groupedPreviewSubjects.tutorials.map((sub) => (
                              <span
                                key={sub.id}
                                title={sub.name}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FAF7F0] border border-[#5C6152]/30 text-[11px] text-[#1C2214]"
                              >
                                <span className="font-mono-num font-semibold text-[#3E4537]">
                                  {sub.code}
                                </span>
                                <span className="text-[#5C6152] truncate max-w-[130px]">
                                  {sub.name}
                                </span>
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Optional Elective Name Input */}
                    {vnitPreviewSchedule.meta.hasElective && (
                      <div>
                        <label
                          htmlFor="vnit-elective-input"
                          className="block text-[11px] font-semibold text-[#3F4F24] mb-1"
                        >
                          Rename your Institute Elective (optional)
                        </label>
                        <input
                          id="vnit-elective-input"
                          type="text"
                          value={electiveName}
                          onChange={(e) => setElectiveName(e.target.value)}
                          placeholder="Leave blank for IE-XXX or type e.g. Economics"
                          className="w-full min-h-[42px] px-3.5 py-2 rounded-xl glass-liquid-inset border border-[#3F4F24]/20 text-sm text-[#1C2214] placeholder:text-[#7A7E6E] focus:outline-none focus:border-[#3F4F24]"
                        />
                      </div>
                    )}

                    {/* Action Row */}
                    <div className="flex flex-col-reverse sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => setStep(4)}
                        className="min-h-[44px] px-4 py-2 rounded-full text-xs font-semibold text-[#4A5042] hover:text-[#1C2214] inline-flex items-center justify-center sm:justify-start gap-1.5 cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5" />
                        <span>Back</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleLockInVnitSchedule}
                        className="glass-jewel-olive min-h-[48px] px-6 py-2.5 rounded-full text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98] transition-transform"
                      >
                        <span>Lock In Schedule & Enter</span>
                        <ArrowRight className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="text-center pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleFinishStandardUpload(vnitBranch)}
                        className="text-xs font-medium text-[#5C6152] hover:text-[#3F4F24] underline underline-offset-4 cursor-pointer"
                      >
                        Upload a custom PDF instead
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </div>
      </main>

      <FooterBadge className="pt-1 pb-[max(1rem,env(safe-area-inset-bottom))]" />
    </div>
  );
}
