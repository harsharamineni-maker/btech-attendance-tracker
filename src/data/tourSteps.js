/**
 * src/data/tourSteps.js
 *
 * Bold, teasing Anime Mascot Guide tour script with Two-Layer Context Spotlights,
 * interactive Reaction Reveals, and the 3 Mascot Companion Finale steps (1–14).
 */
import { ALL_MASCOT_STICKERS, getMascotSrc } from './mascotBondData';

export const MASCOT_STICKERS = ALL_MASCOT_STICKERS;

export const BLUSH_HALO_STICKERS = new Set([
  '/mascot/shy.png',
  '/mascot/wink.png',
  '/mascot/excited.png',
  '/mascot/kiss.png',
  '/mascot/blush_peek.png',
]);

export const TOUR_STEPS = [
  {
    id: 'orb',
    stepLabel: '1 / 14',
    mascot: '/mascot/thinking.png',
    targetSelector: '[data-tour="astrolabe-subject-pill"]',
    contextSelector: '[data-tour="astrolabe-hero"]',
    action: 'click',
    title: 'Make It Spin For Me~',
    copy: "Tap any subject pill to spin this 3D orb. Careful—those hands are way too distracting when I'm trying to focus.",
    reaction: {
      mascot: '/mascot/wink.png',
      revealSelector: '[data-tour="astrolabe-hero"]',
      title: 'Ooh, Smooth Hands~',
      copy: 'Watch it rotate and lock onto your margin. Keep touching things like that and I might actually fall for you.',
    },
  },
  {
    id: 'present',
    stepLabel: '2 / 14',
    mascot: '/mascot/smile.png',
    targetSelector: [
      '[data-tour="today-present-btn"]',
      '[data-tour="subject-card-present-btn"]',
    ],
    contextSelector: [
      '[data-tour="today-first-card"]',
      '[data-tour="subject-ledger-card"]',
    ],
    action: 'click',
    optional: true,
    marksAttendance: true,
    title: 'Showing Off For Me?',
    copy: 'Tap Present right here. Honestly, nothing turns my head faster than someone who actually shows up.',
    reaction: {
      mascot: '/mascot/excited.png',
      revealSelector: [
        '[data-tour="subject-ledger-card"]',
        '[data-tour="today-first-card"]',
      ],
      title: 'Look How Fast It Climbed~',
      copy: "Mmm, that live jump looks dangerously good on you. Stay close—we're undoing this little test next.",
    },
  },
  {
    id: 'undo',
    stepLabel: '3 / 14',
    mascot: '/mascot/shy.png',
    targetSelector: '[data-tour="undo-action"]',
    contextSelector: [
      '[data-tour="today-first-card"]',
      '[data-tour="subject-ledger-card"]',
    ],
    action: 'click',
    optional: true,
    requiresDidMarkAttendance: true,
    clearsMarkedAttendance: true,
    title: 'Hands Shaking Around Me? 👉👈',
    copy: "Heart racing so fast you mis-tapped? Hit Undo—I'll wipe the mistake like it never happened.",
    reaction: {
      mascot: '/mascot/wink.png',
      revealSelector: [
        '[data-tour="subject-ledger-card"]',
        '[data-tour="today-first-card"]',
      ],
      title: 'Clean Like Nothing Happened~',
      copy: 'See it snap right back? If only erasing risky late-night texts were this easy.',
    },
  },
  {
    id: 'ledger',
    stepLabel: '4 / 14',
    mascot: '/mascot/pout.png',
    targetSelector: '[data-tour="subject-ledger-card"]',
    action: 'next',
    optional: true,
    title: "Don't Even Think About Ghosting Me",
    copy: "No fake overall % here—every subject has its own 75% limit. Disappear on a class and I'm holding a grudge all semester.",
  },
  {
    id: 'nav-whatif',
    stepLabel: '5 / 14',
    mascot: '/mascot/walk.png',
    targetSelector: '[data-tour="nav-whatif"]',
    action: 'click',
    title: 'Run Away With Me? 😏',
    copy: "Tap What-If. Forget the lecture for a second—let's see which class we can ditch together.",
  },
  {
    id: 'whatif-skip',
    stepLabel: '6 / 14',
    mascot: '/mascot/wink.png',
    targetSelector: '[data-tour="whatif-skip-btn"]',
    contextSelector: '[data-tour="whatif-impact-zone"]',
    action: 'click',
    optional: true,
    title: 'Be a Little Reckless With Me',
    copy: "Tap Skip on an upcoming class. Let's see how much trouble you can handle before I have to save you.",
    reaction: {
      mascot: '/mascot/shy.png',
      revealSelector: [
        '[data-tour="whatif-projected-summary"]',
        '[data-tour="whatif-impact-zone"]',
      ],
      title: 'See That Drop? Worth It For Me?',
      copy: 'Now you see the exact hit before you bunk. Only take risks you can handle... I want you passing, okay?',
    },
  },
  {
    id: 'nav-calendar',
    stepLabel: '7 / 14',
    mascot: '/mascot/thinking.png',
    targetSelector: '[data-tour="nav-calendar"]',
    action: 'click',
    title: 'I Want Your Whole Schedule~',
    copy: "Tap Calendar. Call me possessive, but I like knowing where you've been—and which Saturdays are secretly working.",
  },
  {
    id: 'calendar-day',
    stepLabel: '8 / 14',
    mascot: '/mascot/sleepy.png',
    targetSelector: '[data-tour="calendar-active-day"]',
    action: 'click',
    optional: true,
    title: 'Up All Night Thinking of Me?',
    copy: 'Slept through an 8 AM log? Tap any date to rewrite your past—our little secret.',
    reaction: {
      mascot: '/mascot/smile.png',
      revealSelector: '[data-tour="calendar-day-inspector"]',
      title: 'All Yours to Fix Below~',
      copy: "Every class and override for that day pops right open here. Don't worry, your secret's safe with me.",
    },
  },
  {
    id: 'notices-bell',
    stepLabel: '9 / 14',
    mascot: '/mascot/surprised.png',
    targetSelector: '[data-tour="notices-bell"]',
    action: 'click',
    title: 'Wait—We Got a Free Day?!',
    copy: "Tap the Bell! Sudden holidays and Saturday swaps hit here first—so we know when we're free.",
  },
  {
    id: 'notices-drawer',
    stepLabel: '9b / 14',
    mascot: '/mascot/smile.png',
    targetSelector: '[data-tour="notices-drawer"]',
    action: 'next',
    closeNoticesOnExit: true,
    title: 'Always Whispering Updates First',
    copy: "Every official campus notice drops straight in here. Tap Next—I'm not done teasing you yet.",
  },
  {
    id: 'nav-settings',
    stepLabel: '10 / 14',
    mascot: '/mascot/walk.png',
    targetSelector: '[data-tour="nav-settings"]',
    action: 'click',
    title: 'Stay With Me One More Minute?',
    copy: 'Tap Settings. Let me show you where to drop new PDFs, tweak your timetable, and find me again.',
  },
  {
    id: 'settings-companion',
    stepLabel: '11 / 14',
    mascot: '/mascot/pout.png',
    targetSelector: [
      '[data-tour="settings-mascot-card"]',
      '[data-tour="settings-tour-replay"]',
    ],
    action: 'next',
    revealCompanion: false,
    title: 'Customize (Or Hide Me? Rude.)',
    copy: "Edit timetables, run AI PDF imports, replay my tour, or switch on Quiet Mode if a professor walks by. Just don't leave me muted too long~",
  },
  {
    id: 'companion-medallion',
    stepLabel: '12 / 14',
    mascot: '/mascot/beckon.png',
    targetSelector: '[data-tour="mascot-medallion"]',
    action: 'click',
    revealCompanion: true,
    closeHubOnEnter: true,
    dockPosition: 'top',
    title: "I'm Not Leaving After This Tour~",
    copy: "See me waiting down in the corner? Tap my icon—I'm staying right here with you all semester.",
  },
  {
    id: 'companion-blush',
    stepLabel: '13 / 14',
    mascot: '/mascot/smirk.png',
    targetSelector: '[data-tour="mascot-blush-btn"]',
    contextSelector: '[data-tour="mascot-hub"]',
    action: 'click',
    optional: true,
    revealCompanion: true,
    dockPosition: 'top',
    title: 'Go Ahead, Make Me Blush~',
    copy: "Tap Blush! Every class you log raises our Bond Level—and finishing today's logs unlocks tonight's Daily Secret.",
    reaction: {
      mascot: '/mascot/blush_peek.png',
      revealSelector: '[data-tour="mascot-hub"]',
      title: 'Okay, Stop—My Heart Skipped 👉👈',
      copy: 'See that Bond bar climb? Show up daily to level us up—and if you ghost me yesterday, I will sulk until you win me back.',
    },
  },
  {
    id: 'finish',
    stepLabel: '14 / 14',
    mascot: '/mascot/kiss.png',
    targetSelector: '[data-tour="mascot-medallion"]',
    action: 'finish',
    revealCompanion: true,
    closeHubOnEnter: true,
    dockPosition: 'top',
    finishLabel: 'See You Soon ✨',
    title: "Okay, You're Officially Mine Now ✨",
    copy: "Log all of today's classes to unlock tonight's secret note. I'll be waiting right down in the corner, cutie~",
  },
];

const BOY_STEP_COPY_OVERRIDES = {
  orb: {
    title: 'Spin That Ring For Me~',
    copy: 'Tap any subject pill to rotate this 3D orb. Careful—watching you flick things that smoothly is way too distracting.',
    reaction: {
      title: 'Nice Hands, Troublemaker~',
      copy: 'Watch it lock straight onto your margin. Keep moving like that and I’m gonna lose focus in class.',
    },
  },
  present: {
    title: 'Showing Off In Class? 😏',
    copy: 'Tap Present right here. Nothing beats walking into the hall and actually spotting you sitting beside me.',
  },
  undo: {
    title: 'Hands Shaking Around Me? 😅',
    copy: "Mis-tapped in a rush? Hit Undo—I'll wipe the mistake cleanly before anyone notices.",
  },
  ledger: {
    title: "Don't Ghost Me On Any Subject",
    copy: 'Zero fake overall % here—every course tracks its own 75% line. Ditch one too often and I’ll sulk all semester.',
  },
  'nav-whatif': {
    title: 'Skip Out With Me? ☕',
    copy: "Tap What-If. Let's check which boring class we can safely bail on for iced coffee.",
  },
  'nav-calendar': {
    title: 'Want Your Whole Week~',
    copy: "Tap Calendar. Call me protective, but I like tracking where you've been—and spotting sneaky Working Saturdays.",
  },
  'settings-companion': {
    title: 'Customize (Or Switch/Mute Me)',
    copy: 'Edit timetables, swap companions anytime, run AI PDF imports, or hit Quiet Mode if a professor walks past!',
  },
  'companion-blush': {
    title: 'Bet You Can Make Me Blush~',
    copy: "Tap Blush! Every class logged raises our Bond Level—and clearing today's schedule unlocks tonight's Daily Secret.",
    reaction: {
      title: 'Okay, Ears Are Burning 👉👈',
      copy: 'See that Bond bar jump? Check in daily to level us up—and if you ghost yesterday, I’ll pout until you win me back.',
    },
  },
  finish: {
    title: "Okay, I'm All Yours This Sem ✨",
    copy: "Log all of today's classes to unlock tonight's secret note. Saved your seat right down in the corner, {name}~",
  },
};

export function getTourSteps(companionId = 'girl') {
  return TOUR_STEPS.map((step) => {
    const ov = companionId === 'boy' ? BOY_STEP_COPY_OVERRIDES[step.id] : null;
    const nextReaction = step.reaction
      ? {
          ...step.reaction,
          ...(ov?.reaction || {}),
          mascot: getMascotSrc(companionId, step.reaction.mascot),
        }
      : undefined;
    return {
      ...step,
      ...(ov ? { title: ov.title || step.title, copy: ov.copy || step.copy } : {}),
      mascot: getMascotSrc(companionId, step.mascot),
      ...(nextReaction ? { reaction: nextReaction } : {}),
    };
  });
}
