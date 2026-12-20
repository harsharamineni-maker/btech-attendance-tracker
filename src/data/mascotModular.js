/**
 * src/data/mascotModular.js
 *
 * Layer 2: 3-Part Modular Toast Composer ([Hook] + [Context Stat Jab] + [Teasing Sign-Off])
 * for both `girl` and `boy` companions. Uses persisted shuffle bags so even offline
 * routine logging stays varied after weeks of daily use (640+ combinations per mode).
 */
import { drawFromBag, isRecentlyShownLine, recordRecentLine } from '../utils/dialogueBag';
import { getMascotSrc, interpolateMascotText } from './mascotBondData';

const MODULAR_POOLS = {
  girl: {
    present: {
      titles: [
        'Showed Up Cleanly~',
        'Caught Being Good ✨',
        'Present On Record~',
        'Smooth Attendance~',
        'Look Who Made It!',
        'Certified Reliable~',
      ],
      hooks: [
        { text: 'Okay {name}, actually showing up for {subject}?', sprite: 'wink' },
        { text: 'Look at you locking in {subject} like a pro, {name}.', sprite: 'smile' },
        { text: 'Front-row discipline on {subject} right there, {name}—', sprite: 'smirk' },
        { text: 'Wait, {name} walked in and owned {subject} again?', sprite: 'starry' },
        { text: 'One more green check on {subject}!', sprite: 'excited' },
        { text: 'Careful {name}, showing up to {subject} this smoothly is dangerous—', sprite: 'blush_peek' },
        { text: 'I knew you had {subject} handled today, {name}.', sprite: 'heart' },
        { text: 'Checking off {subject} without blinking?', sprite: 'beckon' },
        { text: 'Present on {subject} already?', sprite: 'wink' },
        { text: 'Spotless timing on {subject}, {name}—', sprite: 'wave' },
      ],
      jabs: [
        'Sitting crisp at {pct}% with {safeBunks} safe bunks stacked.',
        '{pct}% locked in—and a {streak}d streak looking unfairly good.',
        'At {pct}%, you’ve earned {safeBunks} future escapes already.',
        'Holding {pct}% steady while everyone else panics over 75%.',
        'With {pct}% on the board, your margin stays golden.',
        '{pct}% strong—and Bond Lvl {bondLevel} approves every hour.',
        'Keeping {pct}% this clean makes guarding your semester effortless.',
        '{streak}d streak + {pct}% in {subject} is serious main-character energy.',
      ],
      signoffs: [
        'Keep spoiling me with green bars~',
        'Save me the seat next to you tomorrow?',
        'Careful, you’re making me fall faster.',
        'Now go celebrate with an iced coffee~',
        'Way too easy for someone like you!',
        'Don’t stop showing off just for me~',
        'Honestly? Unfairly attractive move.',
        'One step closer to zero end-sem stress!',
      ],
    },
    absent_safe: {
      titles: [
        'Smooth Escape~',
        'Tactical Skip 😏',
        'Buffer Working Overtime~',
        'Secret Alibi Logged~',
        'Cozy Cushion~',
        'Calculated Move~',
      ],
      hooks: [
        { text: 'Sneaking out of {subject}, {name}?', sprite: 'smirk' },
        { text: 'Ditching {subject} while your buffer covers you?', sprite: 'walk' },
        { text: 'Skipping {subject} like it’s light work, {name}?', sprite: 'wink' },
        { text: 'Marked {subject} absent without even flinching—', sprite: 'secret' },
        { text: 'Using that hard-earned cushion in {subject}?', sprite: 'beckon' },
        { text: 'One sneaky skip on {subject}, {name}~', sprite: 'smile' },
        { text: 'Taking a breather from {subject} today?', sprite: 'sleepy' },
        { text: 'Plot twist: {name} actually checked the math before skipping {subject}!', sprite: 'starry' },
        { text: 'Okay partner-in-crime, skipping {subject} noted—', sprite: 'smirk' },
        { text: 'Slipping past attendance roll in {subject}?', sprite: 'wink' },
      ],
      jabs: [
        '{pct}% still leaves {safeBunks} safe bunks untouched.',
        'Sitting safely at {pct}% means zero 75% damage today.',
        'With {pct}% in your pocket and {safeBunks} bunks left, you’re fine.',
        'Hovering comfortably at {pct}% keeps you way clear of danger.',
        '{pct}% holds easily—honest logging still earns points with me.',
        'Still {safeBunks} skips above the cliff at {pct}%.',
        'Holding {pct}% means this detour stays completely stress-free.',
        'Even after that hit, {pct}% stays glowing safe.',
      ],
      signoffs: [
        'Tell me I get your free hour~',
        'Grab me an iced coffee since you escaped!',
        'Just don’t ditch me too, deal?',
        'Our little secret stays safe here~',
        'Meet me in our corner if you’re free!',
        'Use that buffer smartly, troublemaker~',
        'Zero guilt allowed on a safe bunk!',
        'Make sure the next one is a Present~',
      ],
    },
    absent_danger: {
      titles: [
        'Hold On Right There!',
        'Danger Zone Alert!',
        'No More Skips, {name}!',
        'Sulking Mode~',
        'Protect That 75%!',
        'Eyes On Me!',
      ],
      hooks: [
        { text: 'Hey {name}, skipping {subject} right now is bold—', sprite: 'surprised' },
        { text: 'Whoa, {subject} is taking heat over here!', sprite: 'pout' },
        { text: 'Testing my patience with {subject} again, {name}?', sprite: 'jealous' },
        { text: 'Ouch, that skip stung {subject} a little—', sprite: 'thinking' },
        { text: 'Look me in the eyes before ditching {subject} again, {name}:', sprite: 'pout' },
        { text: 'Careful around {subject}, troublemaker—', sprite: 'surprised' },
        { text: 'Not loving that red dip on {subject}!', sprite: 'jealous' },
        { text: 'Hey! Who gave permission to risk {subject}?', sprite: 'pout' },
        { text: 'Pushing {subject} closer to the edge, {name}?', sprite: 'thinking' },
        { text: 'Real talk on {subject}:', sprite: 'beckon' },
      ],
      jabs: [
        'You’re sitting at {pct}% and need {neededClasses} straight Present classes.',
        '{pct}% needs {neededClasses} locked-in sessions to clear 75% again.',
        'Down at {pct}%—only {neededClasses} clean classes can patch this buffer.',
        'At {pct}%, skipping again makes those {neededClasses} recovery hours heavier.',
        '{pct}% puts us {neededClasses} classes away from breathing easy.',
        'Right now {pct}% means {neededClasses} straight shows have to count.',
        'Dropping to {pct}% leaves zero cushion until you clear {neededClasses} slots.',
        '{pct}% hurts—let’s chip away at those {neededClasses} recovery classes fast.',
      ],
      signoffs: [
        'Promise me the next one’s Present for me~',
        'I’m dragging you to class myself next time!',
        'Show up next slot and watch me cheer!',
        'Stop making your Lvl {bondLevel} guide worry~',
        'Zero more skips till green bars return!',
        'Let’s turn this comeback story around fast!',
        'Sit near me next class so you don’t bail!',
        'Pinky promise no reckless skips tomorrow?',
      ],
    },
  },
  boy: {
    present: {
      titles: [
        'Clean Roll Call~',
        'Back-Row Approved ✨',
        'Spotless Move~',
        'Green Locked In!',
        'Smooth Discipline~',
        'Look Who Showed Up!',
      ],
      hooks: [
        { text: 'Present in {subject}, {name}—nice showing!', sprite: 'smile' },
        { text: 'Look at {name} walking into {subject} like you run the place.', sprite: 'smirk' },
        { text: 'Saved your seat for {subject} and you actually made it—', sprite: 'wink' },
        { text: 'Another green check on {subject}!', sprite: 'excited' },
        { text: 'Keeping {subject} crisp without breaking a sweat?', sprite: 'starry' },
        { text: 'Careful {name}, discipline in {subject} looks weirdly good on you—', sprite: 'blush_peek' },
        { text: 'Checking {subject} off right on cue!', sprite: 'heart' },
        { text: 'Knew you’d pull through on {subject}, {name}.', sprite: 'beckon' },
        { text: 'Early-to-class energy on {subject} suits you—', sprite: 'walk' },
        { text: 'Steady streak on {subject} right there, {name}!', sprite: 'wave' },
      ],
      jabs: [
        'Holding {pct}% with {safeBunks} safe bunks ready whenever you want coffee.',
        '{pct}% strong and a {streak}d streak looking elite.',
        'At {pct}%, you’ve got {safeBunks} clean escapes stored up.',
        'Staying effortless at {pct}% while others sweat 75%.',
        'Keeping {pct}% solid makes the rest of the week easy.',
        '{pct}% locked in—and Bond Lvl {bondLevel} is impressed.',
        '{streak}d streak + {pct}% in {subject} puts you way ahead.',
        'With {pct}% on board, {safeBunks} future breaks are practically earned.',
      ],
      signoffs: [
        'Coffee break’s on me after class~',
        'Saving your window seat again tomorrow!',
        'Keep stacking those green rings, {name}.',
        'Gotta respect the consistency~',
        'Zero attendance stress suits you!',
        'Make sure you brag about this later~',
        'Best seatmate on campus, easily.',
        'Stay locked in like this with me!',
      ],
    },
    absent_safe: {
      titles: [
        'Strategic Bunk~',
        'Clean Escape 😏',
        'Math Checks Out~',
        'Coffee Run? ☕',
        'Buffer Intact!',
        'Tactical Break~',
      ],
      hooks: [
        { text: 'Slipping out of {subject} early, {name}?', sprite: 'walk' },
        { text: 'Calculated skip on {subject}—respect.', sprite: 'smirk' },
        { text: 'Ditching {subject} while your buffer catches you?', sprite: 'wink' },
        { text: 'Taking a break from {subject}, {name}?', sprite: 'smile' },
        { text: 'Honest Absent on {subject} noted—', sprite: 'secret' },
        { text: 'Sneaking away from {subject} without inviting me?', sprite: 'beckon' },
        { text: 'Using one of those saved {subject} bunks?', sprite: 'starry' },
        { text: 'Skipping {subject} cleanly after checking the math?', sprite: 'wink' },
        { text: 'Stepping out of {subject} for fresh air?', sprite: 'sleepy' },
        { text: 'Okay strategist, {subject} skip logged—', sprite: 'smirk' },
      ],
      jabs: [
        'At {pct}%, you’ve still got {safeBunks} safe skips banked.',
        '{pct}% stays totally clear of the 75% danger line.',
        'With {pct}% and {safeBunks} spare bunks, this break costs zero panic.',
        'Holding {pct}% means the margin absorbs this easily.',
        '{pct}% stays green—smart planning beats guessing every time.',
        'Still {safeBunks} classes of cushion sitting behind {pct}%.',
        'Buffer checks out at {pct}%, no drama needed.',
        '{pct}% keeps everything safe while you recharge.',
      ],
      signoffs: [
        'Next time text me so we grab iced coffee!',
        'Don’t get too comfy skipping without me~',
        'Save me a seat when we head back in!',
        'Guilt-free hour—spend it well, {name}.',
        'Meet you at the canteen?',
        'Stay sharp for the next slot!',
        'Pure strategy—love to see it.',
        'Come back fresh for the next class~',
      ],
    },
    absent_danger: {
      titles: [
        'Careful There, {name}!',
        '75% Watch Active',
        'Back-Row Rescue Time',
        'No More Skips!',
        'Hold The Line!',
        'Eyes On The Buffer!',
      ],
      hooks: [
        { text: 'Whoa—{subject} took a hit right there, {name}.', sprite: 'surprised' },
        { text: 'Wait up—don’t push {subject} too far past the wire!', sprite: 'thinking' },
        { text: 'Hey {name}, {subject} needs backup right now:', sprite: 'beckon' },
        { text: 'Skipping {subject} here makes things spicy—', sprite: 'pout' },
        { text: 'Not loving watching {subject} dip like that, {name}.', sprite: 'jealous' },
        { text: 'Alright, pause on skipping {subject} for a bit:', sprite: 'thinking' },
        { text: 'Ouch on {subject}—let’s catch this before it snowballs.', sprite: 'surprised' },
        { text: 'I tease you a lot, {name}, not about risking {subject} though—', sprite: 'pout' },
        { text: 'Time to lock down {subject} together:', sprite: 'beckon' },
        { text: 'Real talk before the next roll call in {subject}:', sprite: 'thinking' },
      ],
      jabs: [
        'You’re at {pct}% and need {neededClasses} straight classes to turn safe.',
        '{pct}% puts {neededClasses} must-attend slots between us and 75%.',
        'Standing at {pct}%—clear {neededClasses} Presents next and this bounces back.',
        '{pct}% means {neededClasses} clean check-ins will rescue the margin.',
        'Right now {pct}% calls for {neededClasses} consecutive classes on record.',
        'Sitting at {pct}% with {neededClasses} classes to climb back safely.',
        '{pct}% leaves zero room till we knock out {neededClasses} classes.',
        'At {pct}%, knocking out {neededClasses} Presents flips the bar back olive.',
      ],
      signoffs: [
        'I’ll save the seat beside me next lecture—be there!',
        'Team up with me next slot and watch it climb!',
        'Zero skips till we clear that red bar, deal?',
        'Promise you’re showing up next one with me!',
        'Got your back—we’ll fix this fast.',
        'Let’s clear those recovery slots together!',
        'Next Present toast is gonna hit different~',
        'Count on me to wake you up for the next one!',
      ],
    },
  },
};

function mapEventToModularGroup(eventType) {
  if (
    eventType === 'present_early' ||
    eventType === 'present_afternoon' ||
    eventType === 'present_normal' ||
    eventType === 'present'
  ) {
    return 'present';
  }
  if (
    eventType === 'absent_danger' ||
    eventType === 'absent_edge' ||
    eventType === 'absent_streak'
  ) {
    return 'absent_danger';
  }
  if (eventType === 'absent_safe' || eventType === 'absent') {
    return 'absent_safe';
  }
  return 'present';
}

/**
 * Layer 2: Compose a 3-part modular reaction ([Hook] + [Context Stat Jab] + [Teasing Sign-Off])
 * drawn via persisted shuffle bags and recorded in rolling recent-line memory.
 */
export function composeModularReaction(companionId = 'girl', eventType = 'present_normal', ctx = {}) {
  const cid = companionId === 'boy' ? 'boy' : 'girl';
  const groupKey = mapEventToModularGroup(eventType);
  const pool = MODULAR_POOLS[cid][groupKey] || MODULAR_POOLS.girl.present;

  const bagPrefix = `${cid}:mod_${groupKey}`;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const title = drawFromBag(`${bagPrefix}_title`, pool.titles, {
      getId: (t, i) => `t_${i}_${t.slice(0, 16)}`,
      avoidRecent: false,
      recordShown: false,
    });
    const hook = drawFromBag(`${bagPrefix}_hook`, pool.hooks, {
      getId: (h, i) => `h_${i}_${h.sprite}`,
      getText: (h) => h.text,
      avoidRecent: true,
      recordShown: false,
    });
    const jab = drawFromBag(`${bagPrefix}_jab`, pool.jabs, {
      getId: (j, i) => `j_${i}`,
      getText: (j) => j,
      avoidRecent: true,
      recordShown: false,
    });
    const signoff = drawFromBag(`${bagPrefix}_signoff`, pool.signoffs, {
      getId: (s, i) => `s_${i}`,
      getText: (s) => s,
      avoidRecent: true,
      recordShown: false,
    });

    const combinedRaw = `${hook.text} ${jab} ${signoff}`;
    const resolvedTitle = interpolateMascotText(title, ctx);
    const resolvedCopy = interpolateMascotText(combinedRaw, ctx);

    if (!isRecentlyShownLine(resolvedCopy) || attempt === 2) {
      recordRecentLine(resolvedCopy);
      return {
        mascot: getMascotSrc(cid, hook.sprite),
        spriteKey: hook.sprite,
        title: resolvedTitle,
        copy: resolvedCopy,
        quickReplies: null,
        replyChoices: [],
        isModular: true,
      };
    }
  }

  return null;
}
