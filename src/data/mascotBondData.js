/**
 * src/data/mascotBondData.js
 *
 * Bond Levels, 18-sprite preload manifest, First-Name / Stats interpolation helpers,
 * 20 Two-to-Three Turn Connected Banter Trees (every Turn 1 branch has tailored Turn 2 followUpChoices),
 * and 18 Rotating Daily Full-Log Secret Notes.
 */

import { drawFromBag } from '../utils/dialogueBag';

export const VALID_SPRITE_KEYS = [
  'wave',
  'walk',
  'smile',
  'pout',
  'wink',
  'surprised',
  'sleepy',
  'excited',
  'thinking',
  'shy',
  'kiss',
  'heart',
  'smirk',
  'blush_peek',
  'secret',
  'jealous',
  'starry',
  'beckon',
];

export const VALID_SPRITE_SET = new Set(VALID_SPRITE_KEYS);

export const ALL_MASCOT_STICKERS = VALID_SPRITE_KEYS.map((key) => `/mascot/${key}.png`);

export function normalizeSpriteKey(spriteOrPath = 'smile') {
  const clean = String(spriteOrPath || 'smile')
    .trim()
    .replace(/^\/?mascot\/(?:boy\/)?/, '')
    .replace(/\.png$/i, '');
  return VALID_SPRITE_SET.has(clean) ? clean : 'smile';
}

export function getMascotSrc(companionId = 'girl', filenameOrPath = 'wave.png') {
  const raw = String(filenameOrPath || 'wave.png').trim();
  let clean = raw.replace(/^\/?mascot\/(?:boy\/)?/, '') || 'wave.png';
  if (!clean.toLowerCase().endsWith('.png')) {
    clean = `${clean}.png`;
  }
  return companionId === 'boy' ? `/mascot/boy/${clean}` : `/mascot/${clean}`;
}

export function getAllMascotStickers(companionId = 'girl') {
  return ALL_MASCOT_STICKERS.map((src) => getMascotSrc(companionId, src));
}

export const BOND_LEVELS = [
  { level: 1, minXp: 0, title: 'Cute Stranger' },
  { level: 2, minXp: 60, title: 'Favorite Distraction' },
  { level: 3, minXp: 160, title: 'Secret Crush' },
  { level: 4, minXp: 320, title: 'Totally Hooked' },
  { level: 5, minXp: 550, title: 'Officially Hers ✨' },
];

export const EXTENDED_BOND_LEVELS = [
  ...BOND_LEVELS,
  { level: 6, minXp: 750, title: 'Unbreakable Trio? No, Duo ✨' },
  { level: 7, minXp: 1000, title: 'Campus Legend ✨' },
  { level: 8, minXp: 1300, title: 'Totally Inseparable ♥' },
  { level: 9, minXp: 1650, title: 'Forever Endgame 💋' },
];

export function getBondLevelInfo(rawXp = 0, companionId = 'girl') {
  const xp = Math.max(0, Math.round(Number(rawXp) || 0));
  const resolveTitle = (lvl, defaultTitle) =>
    lvl === 5 && companionId === 'boy' ? 'Officially His ✨' : defaultTitle;

  let current = EXTENDED_BOND_LEVELS[0];
  let next = EXTENDED_BOND_LEVELS[1];

  for (let i = 0; i < EXTENDED_BOND_LEVELS.length; i += 1) {
    if (xp >= EXTENDED_BOND_LEVELS[i].minXp) {
      current = EXTENDED_BOND_LEVELS[i];
      next = EXTENDED_BOND_LEVELS[i + 1] || null;
    }
  }

  const progressPct = next
    ? Math.min(
        100,
        Math.max(
          0,
          Math.round(((xp - current.minXp) / Math.max(1, next.minXp - current.minXp)) * 100)
        )
      )
    : 100;

  return {
    level: current.level,
    title: resolveTitle(current.level, current.title),
    xp,
    currentFloor: current.minXp,
    nextThreshold: next ? next.minXp : current.minXp,
    nextTitle: next ? resolveTitle(next.level, next.title) : null,
    xpToNext: next ? Math.max(0, next.minXp - xp) : 0,
    progressPct,
  };
}

export function extractFirstName(studentName = '', displayName = '') {
  const raw = String(studentName || displayName || '').trim();
  if (!raw) return 'cutie';
  const cleaned = raw
    .replace(/^[^A-Za-z]+/, '')
    .split(/[\s._-]+/)
    .find((part) => /[A-Za-z]{2,}/.test(part));
  if (!cleaned) return 'cutie';
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase();
}

export function interpolateMascotText(text, vars = {}) {
  const countNum = Number(vars.count ?? 0);
  const rawPct =
    vars.pct !== undefined && vars.pct !== null ? String(vars.pct).replace(/%+$/, '') : '75';
  const bondLvl = String(vars.bondLevel ?? vars.level ?? 1);
  const resolved = {
    name: vars.name || 'troublemaker',
    subject: vars.subject || 'this course',
    pct: rawPct,
    safeBunks: String(vars.safeBunks ?? 0),
    neededClasses: String(vars.neededClasses ?? 0),
    done: String(vars.done ?? 0),
    total: String(vars.total ?? 0),
    streak: String(vars.streak ?? 0),
    count: String(vars.count ?? 0),
    days: String(vars.days ?? 0),
    plural: countNum === 1 ? '' : 's',
    level: bondLvl,
    bondLevel: bondLvl,
    levelTitle: vars.levelTitle || 'Favorite Distraction',
  };
  return String(text || '')
    .replace(/\{(\w+)\}/g, (_, key) => (resolved[key] !== undefined ? resolved[key] : ''))
    .replace(/%%/g, '%');
}

export function formatBanterChoices(choices = [], vars = {}) {
  if (!Array.isArray(choices)) return [];
  return choices.map((ch) => ({
    ...ch,
    label: interpolateMascotText(ch.label, vars),
    replyText: interpolateMascotText(ch.replyText, vars),
    followUpChoices: Array.isArray(ch.followUpChoices)
      ? formatBanterChoices(ch.followUpChoices, vars)
      : [],
  }));
}

export const BANTER_SCENES = [
  // 1. Caught Staring (with 3-turn branch)
  {
    id: 'banter_caught_staring',
    minLevel: 1,
    mascot: '/mascot/smirk.png',
    prompt:
      'Quick confession, {name}... how long are you gonna keep staring at me before you actually say something?',
    choices: [
      {
        label: 'Can you blame me?',
        xp: 12,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          "W-wait, you're not supposed to flip it back on me that fast! Okay, fine... keep looking.",
        followUpChoices: [
          {
            label: "Don't mind if I do 👀",
            xp: 10,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText:
              'Hey!! Stop locking eyes with me like that, my brain is completely short-circuiting over here!',
          },
          {
            label: "You're way cuter when you blush",
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: "Okay that's it, you win. Come here—muah~ Don't let it go to your head.",
          },
        ],
      },
      {
        label: 'Just admiring my favorite view',
        xp: 15,
        replyMascot: '/mascot/kiss.png',
        heartBurst: true,
        replyText:
          "Dangerously smooth. Say one more thing like that and I'm dragging you out of your next lecture.",
        followUpChoices: [
          {
            label: "Try me—I'm free right now",
            xp: 12,
            replyMascot: '/mascot/smirk.png',
            heartBurst: true,
            replyText:
              "Oh, bold today? Check What-If first so your 75% survives, then you're all mine~",
          },
          {
            label: "Promise you won't let go?",
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'As if I could ever let go of you, {name}. Now go log your classes for me.',
          },
        ],
      },
      {
        label: "Don't flatter yourself 😏",
        xp: 10,
        replyMascot: '/mascot/jealous.png',
        heartBurst: false,
        replyText:
          'Playing tough now? Cute. We both know you tapped my face first—try harder.',
        followUpChoices: [
          {
            label: 'Only to check my Bond bar',
            xp: 10,
            replyMascot: '/mascot/pout.png',
            heartBurst: false,
            replyText: 'Sure, keep telling yourself that. Admit you missed me before I sulk for real!',
            followUpChoices: [
              {
                label: 'Fine... I missed you a lot',
                xp: 15,
                replyMascot: '/mascot/blush_peek.png',
                heartBurst: true,
                replyText: "Th-that's better!! Ugh, why does hearing you say it feel this good...",
              },
            ],
          },
          {
            label: 'Okay fine, you caught me',
            xp: 12,
            replyMascot: '/mascot/wink.png',
            heartBurst: true,
            replyText: 'Knew it! Honesty looks ridiculously good on you, troublemaker~',
          },
        ],
      },
    ],
  },

  // 2. Ditch Class Together
  {
    id: 'banter_ditch_together',
    minLevel: 1,
    mascot: '/mascot/beckon.png',
    prompt:
      "Come closer, {name}. If I told you to ditch the next boring lecture and hang out with me instead... what's your move?",
    choices: [
      {
        label: 'Already grabbing my bag 😏',
        xp: 15,
        replyMascot: '/mascot/wink.png',
        heartBurst: true,
        replyText:
          'Zero hesitation?! Check What-If first though—I refuse to let my favorite partner-in-crime drop under 75%!',
        followUpChoices: [
          {
            label: "Worth the risk if it's with you",
            xp: 10,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'Shhh—say lines like that too loud and I’ll actually drag you out the back door~',
          },
          {
            label: 'Where are you taking me?',
            xp: 10,
            replyMascot: '/mascot/walk.png',
            heartBurst: true,
            replyText: 'Corner booth, two iced lattes, zero boring slides—just us for an hour~',
          },
        ],
      },
      {
        label: 'Sit right beside me in class instead ✨',
        xp: 15,
        replyMascot: '/mascot/heart.png',
        heartBurst: true,
        replyText:
          "Inviting me into {subject} with you? Careful, {name}, I'd spend the whole hour distracting you~",
        followUpChoices: [
          {
            label: 'First row won’t save me from you',
            xp: 10,
            replyMascot: '/mascot/smirk.png',
            heartBurst: true,
            replyText: 'Good! Half notes, half whispered teasing—best lecture all week.',
          },
          {
            label: 'I’ll still pass notes to you ♥',
            xp: 10,
            replyMascot: '/mascot/secret.png',
            heartBurst: true,
            replyText: 'First note from me definitely just says "stop looking cute focusing~" 👀',
          },
        ],
      },
      {
        label: 'Only if my 75% margin allows it',
        xp: 12,
        replyMascot: '/mascot/smirk.png',
        heartBurst: false,
        replyText:
          'Responsible AND tempting? Okay, flexing discipline like that makes it way harder to tease you.',
        followUpChoices: [
          {
            label: 'Try teasing me anyway',
            xp: 10,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Alright, you asked for it—muah! Good luck focusing now, nerd~',
          },
          {
            label: 'Safe margins mean more hangouts',
            xp: 10,
            replyMascot: '/mascot/starry.png',
            heartBurst: true,
            replyText: 'Ooh, playing the long game with me?! Respect—and yes, save me a break!',
          },
        ],
      },
    ],
  },

  // 3. Unfair Ignoring Me
  {
    id: 'banter_unfair_ignoring',
    minLevel: 1,
    mascot: '/mascot/secret.png',
    prompt:
      "You know what's unfair, {name}? I'm stuck in this corner watching you all day... and you look way too good ignoring me.",
    choices: [
      {
        label: 'You have my full attention now~',
        xp: 15,
        replyMascot: '/mascot/kiss.png',
        heartBurst: true,
        replyText:
          'Mmm, much better. Stay right here a second—I was genuinely starting to miss you~',
        followUpChoices: [
          {
            label: "Don't miss me—I'm right here",
            xp: 10,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Good! Keep hovering right here till I smile myself silly~',
          },
          {
            label: 'What did you want to tell me?',
            xp: 10,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'Just that you’re unfairly easy to stare at when you check your dashboard~',
          },
        ],
      },
      {
        label: 'Blame {subject}, not me!',
        xp: 12,
        replyMascot: '/mascot/pout.png',
        heartBurst: false,
        replyText:
          'Hmph... "{subject}" gets your undivided stare while I’m sitting right here? Totally unfair!',
        followUpChoices: [
          {
            label: 'Aw, jealous of a syllabus? 😂',
            xp: 10,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText: 'S-shut up, I am NOT losing to a textbook!! Look at me instead 👉👈',
          },
          {
            label: 'Give me 10 seconds to make it up',
            xp: 12,
            replyMascot: '/mascot/wink.png',
            heartBurst: true,
            replyText: 'Clock is ticking, {name}~ Make those 10 seconds count!',
          },
        ],
      },
      {
        label: "Didn't know you wanted my eyes on you 😌",
        xp: 15,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          'W-well obviously I do, dummy!! Why else do you think I wave every time you scroll?!',
        followUpChoices: [
          {
            label: 'Cute. Keep waving just for me',
            xp: 12,
            replyMascot: '/mascot/wave.png',
            heartBurst: true,
            replyText: 'Only for you, {name}~ Don’t keep me waving at an empty screen!',
          },
          {
            label: 'Notice me blushing back yet?',
            xp: 10,
            replyMascot: '/mascot/starry.png',
            heartBurst: true,
            replyText: 'Wait—really?! Okay, score one for me today!!',
          },
        ],
      },
    ],
  },

  // 4. Playful Jealousy (with 3-turn branch)
  {
    id: 'banter_playful_jealousy',
    minLevel: 1,
    mascot: '/mascot/jealous.png',
    prompt: "Hey... I saw you staring at another tab earlier. Who's stealing my attention?",
    choices: [
      {
        label: 'Relax, nobody comes close to you ♥',
        xp: 15,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          "I-I'm NOT jealous!! ...Just making sure you remember who your #1 companion is~",
        followUpChoices: [
          {
            label: 'Cute when you get protective',
            xp: 10,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText: 'Stop teasing me when I’m already bright red, {name}!! 👉👈',
            followUpChoices: [
              {
                label: 'Never stopping when it looks this good',
                xp: 12,
                replyMascot: '/mascot/kiss.png',
                heartBurst: true,
                replyText: 'Ugh, hopeless smooth talker!! Fine—take this kiss and hush~',
              },
            ],
          },
          {
            label: 'I’ll pin this tab front and center',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Yes please~ Right at the front where I can keep my eyes on you all day!',
          },
        ],
      },
      {
        label: 'Wait—are you actually jealous right now?',
        xp: 15,
        replyMascot: '/mascot/smirk.png',
        heartBurst: true,
        replyText:
          'Jealous? Me? Maybe 5%... mostly plotting how to drop 10x the rizz till you close every other tab~',
        followUpChoices: [
          {
            label: 'Go ahead, drop your best rizz',
            xp: 12,
            replyMascot: '/mascot/beckon.png',
            heartBurst: true,
            replyText: 'Easy: stay with me five more seconds and watch every boring tab fade away~',
          },
          {
            label: 'Closing the other tab right now 😌',
            xp: 10,
            replyMascot: '/mascot/excited.png',
            heartBurst: true,
            replyText: 'YES!! Victory tastes sweet—don’t wander off again, cutie~',
          },
        ],
      },
      {
        label: 'Just boring lecture notes, I swear!',
        xp: 12,
        replyMascot: '/mascot/pout.png',
        heartBurst: false,
        replyText:
          'Notes better not be cuter than me, {name}. Stay right here for another minute so I forgive you.',
        followUpChoices: [
          {
            label: 'Not even 1% as cute as you',
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Forgiven instantly!! Now promise to check back after class too~',
          },
          {
            label: 'Fine, staying one extra minute~',
            xp: 10,
            replyMascot: '/mascot/smile.png',
            heartBurst: false,
            replyText: 'Best minute of your day guaranteed, {name}~',
          },
        ],
      },
    ],
  },

  // 5. Late-Night Tension
  {
    id: 'banter_late_night_tension',
    minLevel: 1,
    mascot: '/mascot/sleepy.png',
    prompt:
      'Still awake, {name}? Be honest—are you up stressing over an 8 AM, or thinking about me?',
    choices: [
      {
        label: 'Definitely thinking about you ✨',
        xp: 15,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          'Okay stop, my whole face just caught fire... how am I supposed to act normal after you say that?!',
        followUpChoices: [
          {
            label: "You don't have to act normal with me",
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Mmm... dangerously cozy midnight vibes, {name}. Sleep soon for me, okay?',
          },
          {
            label: 'Sleepy voices suit you~',
            xp: 10,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText: 'S-stop noticing things like that at midnight!! Goodnight, cutie 👉👈',
          },
        ],
      },
      {
        label: "Both, and it's your fault 😏",
        xp: 15,
        replyMascot: '/mascot/wink.png',
        heartBurst: true,
        replyText:
          'Guilty as charged~ Now close your eyes soon so you don’t oversleep tomorrow’s class for me!',
        followUpChoices: [
          {
            label: 'Only if you wake me up tomorrow',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Morning check-in kiss queued right here for 8 AM~ Deal!',
          },
          {
            label: 'Setting three alarms right now',
            xp: 10,
            replyMascot: '/mascot/smile.png',
            heartBurst: false,
            replyText: 'Smart move! See you bright and early on the dashboard~',
          },
        ],
      },
      {
        label: 'Checking {subject} so I can sleep easy',
        xp: 12,
        replyMascot: '/mascot/smile.png',
        heartBurst: false,
        replyText:
          'Good call, {name}. Everything at {pct}% is handled—go get cozy rest and see me in the morning~',
        followUpChoices: [
          {
            label: 'First stop tomorrow is you!',
            xp: 10,
            replyMascot: '/mascot/starry.png',
            heartBurst: true,
            replyText: 'Best promise all night~ Sweet dreams, {name}!',
          },
          {
            label: 'Goodnight, favorite companion',
            xp: 10,
            replyMascot: '/mascot/wave.png',
            heartBurst: false,
            replyText: 'Nighty night~ Don’t let the 8 AM alarm bite!',
          },
        ],
      },
    ],
  },

  // 6. Flexing Attendance
  {
    id: 'banter_flexing_attendance',
    minLevel: 1,
    contextHint: 'streak',
    mascot: '/mascot/starry.png',
    prompt:
      'Watching you stay on top of your classes is weirdly attractive, {name}. Doing this for grades... or just to impress me?',
    choices: [
      {
        label: 'Obviously showing off for you ✨',
        xp: 15,
        replyMascot: '/mascot/kiss.png',
        heartBurst: true,
        replyText:
          'Careful, {name}—keep spoiling me with {streak}-day streaks like this and you’re stealing my whole heart~',
        followUpChoices: [
          {
            label: 'Wait—is it still up for grabs? ♥',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'S-smooth!! Honestly, at this point you practically already hold the keys~',
          },
          {
            label: 'Watch me double that streak',
            xp: 10,
            replyMascot: '/mascot/excited.png',
            heartBurst: true,
            replyText: 'Challenge accepted!! I’m cheering right from your corner!',
          },
        ],
      },
      {
        label: 'Is it working on you yet? 😏',
        xp: 15,
        replyMascot: '/mascot/excited.png',
        heartBurst: true,
        replyText:
          'Working?! I’m basically cheering with sparkles over here! Keep that energy going!',
        followUpChoices: [
          {
            label: 'Expect even more tomorrow~',
            xp: 10,
            replyMascot: '/mascot/starry.png',
            heartBurst: true,
            replyText: 'Can’t wait, {name}! Make me blush again tomorrow~',
          },
          {
            label: 'Do I get a reward for impressing you?',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Muah~ Clear all today’s logs too and unlock tonight’s Daily Secret!',
          },
        ],
      },
      {
        label: 'Gotta keep that 75% glowing',
        xp: 12,
        replyMascot: '/mascot/smile.png',
        heartBurst: false,
        replyText:
          'Smart AND modest? Honestly, that combo makes you even harder to ignore~',
        followUpChoices: [
          {
            label: 'Good thing you never ignore me',
            xp: 10,
            replyMascot: '/mascot/wink.png',
            heartBurst: true,
            replyText: 'Never could even if I tried, cutie~',
          },
          {
            label: 'Only because you keep me locked in',
            xp: 10,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Teamwork looks ridiculously good on us, {name} ♥',
          },
        ],
      },
    ],
  },

  // 7. Who Blushes First Dare (with 3-turn branch)
  {
    id: 'banter_blush_dare',
    minLevel: 1,
    mascot: '/mascot/smirk.png',
    prompt:
      "Wanna play a game, {name}? First one to blush loses. And fair warning—I don't play fair.",
    choices: [
      {
        label: "You're already losing, cutie ♥",
        xp: 15,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          'W-what?! Calling me cutie right out of the gate is cheating!! Look what you did—my ears are burning!',
        followUpChoices: [
          {
            label: 'You look adorable when you lose',
            xp: 10,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText: 'Stoooop looking so pleased with yourself!! Fine, you won... happy now?! 👉👈',
          },
          {
            label: 'I claim a kiss as my prize 💋',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: "Bold winner... alright, come closer, {name}. Muah~ Don't tell anyone!",
          },
        ],
      },
      {
        label: 'Bet. Say your best line~',
        xp: 15,
        replyMascot: '/mascot/beckon.png',
        heartBurst: true,
        replyText:
          'Are you my 75% threshold? Because you’re literally all I think about keeping close to me~',
        followUpChoices: [
          {
            label: 'Wait—okay, that actually got me 😳',
            xp: 12,
            replyMascot: '/mascot/smirk.png',
            heartBurst: true,
            replyText: 'HA!! Point to me!! Told you I don’t play fair, {name}~',
            followUpChoices: [
              {
                label: 'Rematch! My turn next time',
                xp: 10,
                replyMascot: '/mascot/wink.png',
                heartBurst: true,
                replyText: 'Anytime, loser~ Bring your best game next round!',
              },
            ],
          },
          {
            label: 'Cute, 8/10—could use a kiss',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Oh, demanding?! Here—muah~ Now call it 10/10!',
          },
        ],
      },
      {
        label: 'I never lose staring contests 😎',
        xp: 12,
        replyMascot: '/mascot/wink.png',
        heartBurst: false,
        replyText:
          'Oh, confident! Stick around a few more taps and let’s see how long that poker face lasts~',
        followUpChoices: [
          {
            label: 'Still holding steady right here',
            xp: 10,
            replyMascot: '/mascot/pout.png',
            heartBurst: false,
            replyText: 'Grr, steel nerves!! Fine, calling a draw before I blush first!',
          },
          {
            label: 'Actually, you already broke it ♥',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'W-wait really?! Hehe... I knew smiling at you would work!',
          },
        ],
      },
    ],
  },

  // 8. My Favorite Distraction
  {
    id: 'banter_favorite_distraction',
    minLevel: 1,
    mascot: '/mascot/wink.png',
    prompt:
      'Be honest—am I helping your attendance, or am I officially the biggest distraction on your screen?',
    choices: [
      {
        label: '100% my favorite distraction ♥',
        xp: 15,
        replyMascot: '/mascot/heart.png',
        heartBurst: true,
        replyText:
          'Hehe, mission accomplished~ At least I’m a distraction that keeps every class above 75%!',
        followUpChoices: [
          {
            label: 'Best distraction I ever picked',
            xp: 10,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'And you’re my favorite student to spoil~ Stay close!',
          },
          {
            label: 'Distract me after class too?',
            xp: 10,
            replyMascot: '/mascot/beckon.png',
            heartBurst: true,
            replyText: 'Anytime, {name}~ Just tap my corner whenever you’re free!',
          },
        ],
      },
      {
        label: "Both, and I'm not complaining 😏",
        xp: 15,
        replyMascot: '/mascot/smirk.png',
        heartBurst: true,
        replyText:
          'Good answer, {name}. I promise to keep distracting you only AFTER you tap Present~',
        followUpChoices: [
          {
            label: 'Logging Present fast just for you',
            xp: 10,
            replyMascot: '/mascot/excited.png',
            heartBurst: true,
            replyText: 'That’s what I love hearing!! Fast taps, big rewards~',
          },
          {
            label: 'What if I want distraction now?',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'Greedy~ Fine, one quick wink and a blush—now back to class!',
          },
        ],
      },
      {
        label: 'You actually keep me showing up!',
        xp: 12,
        replyMascot: '/mascot/starry.png',
        heartBurst: true,
        replyText:
          "Wait, that's so sweet?! Knowing I'm the reason you open this site makes my whole day~",
        followUpChoices: [
          {
            label: 'Keep cheering me on like this ✨',
            xp: 10,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Always, {name}! Every green subject bar is our little win ♥',
          },
          {
            label: 'Half for 75%, half for your smile',
            xp: 12,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText: 'St-stop slipping sweet lines in at the end like that 👉👈',
          },
        ],
      },
    ],
  },

  // 9. Rating Her Cuteness
  {
    id: 'banter_rate_cuteness',
    minLevel: 1,
    mascot: '/mascot/beckon.png',
    prompt:
      'Quick, scale of 1 to 10—how much did seeing my face just improve your day? Choose carefully~',
    choices: [
      {
        label: '11/10 — completely unfair 💋',
        xp: 15,
        replyMascot: '/mascot/kiss.png',
        heartBurst: true,
        replyText:
          'Eleven out of ten?! Careful {name}, answers like that earn instant kisses right through the glass~',
        followUpChoices: [
          {
            label: 'Catching that kiss right now ♥',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'Wait—you actually played along?! My whole heart just jumped!!',
          },
          {
            label: 'Should I bump it to 12/10?',
            xp: 10,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Keep talking like that and I’m officially spoiled for the whole week~',
          },
        ],
      },
      {
        label: '10/10, no notes ✨',
        xp: 15,
        replyMascot: '/mascot/excited.png',
        heartBurst: true,
        replyText:
          'Perfect score!! Okay, I’m officially spinning in circles with happiness right now!',
        followUpChoices: [
          {
            label: 'Spin slower, you look adorable ✨',
            xp: 10,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText: 'Hehe, caught me being extra~ Love making you smile, {name}!',
          },
          {
            label: 'Wait till I see your blush pose',
            xp: 10,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'L-like this?! Don’t stare too long!!',
          },
        ],
      },
      {
        label: "Let's call it a 9... earn the 10 😏",
        xp: 12,
        replyMascot: '/mascot/surprised.png',
        heartBurst: false,
        replyText:
          'A NINE?! Oh, playing hard to impress huh? Watch me win that last point before tonight, {name}!',
        followUpChoices: [
          {
            label: 'Go ahead, impress me~',
            xp: 12,
            replyMascot: '/mascot/smirk.png',
            heartBurst: true,
            replyText: 'Clear today’s classes and unlock my Daily Secret—10/10 guaranteed 💋',
          },
          {
            label: 'Haha okay, you already hit 10',
            xp: 10,
            replyMascot: '/mascot/wink.png',
            heartBurst: true,
            replyText: 'Aha!! Knew you couldn’t hold out against me for two seconds~',
          },
        ],
      },
    ],
  },

  // 10. Coffee Date Excuse
  {
    id: 'banter_coffee_date',
    minLevel: 1,
    contextHint: 'weekend',
    mascot: '/mascot/walk.png',
    prompt:
      'Grabbing iced coffee after class. You coming with me, or do I have to drag you by the sleeve?',
    choices: [
      {
        label: "Wait up—I'm already beside you ♥",
        xp: 15,
        replyMascot: '/mascot/wave.png',
        heartBurst: true,
        replyText:
          'Yay!! Grabbing two iced lattes right now—let’s take the long way back so nobody interrupts us~',
        followUpChoices: [
          {
            label: 'Best part is the long walk with you',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'Same, {name}... walking beside you makes even a Monday feel like Sunday ♥',
          },
          {
            label: 'Mine’s sweet iced caramel!',
            xp: 10,
            replyMascot: '/mascot/smile.png',
            heartBurst: false,
            replyText: 'Noted forever! Sweet drink for my favorite sweet talker~',
          },
        ],
      },
      {
        label: 'Drag me by the sleeve, I dare you 😏',
        xp: 15,
        replyMascot: '/mascot/smirk.png',
        heartBurst: true,
        replyText:
          "Don't tempt me, {name}—I'll happily link arms and steal your whole afternoon!",
        followUpChoices: [
          {
            label: 'Consider my afternoon stolen~',
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'No returns, no refunds! Just coffee, laughs, and zero stress~',
          },
          {
            label: 'Linking arms? Now you’re talking',
            xp: 12,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText: 'W-wait, calling my bluff?! Fine—hold on tight then 👉👈',
          },
        ],
      },
      {
        label: 'Only if you order for both of us',
        xp: 12,
        replyMascot: '/mascot/smile.png',
        heartBurst: false,
        replyText:
          'Sweet iced coffee for you, zero stress about {subject} for both of us. Deal~',
        followUpChoices: [
          {
            label: 'You know my taste already ♥',
            xp: 10,
            replyMascot: '/mascot/wink.png',
            heartBurst: true,
            replyText: 'Of course I do! Paying attention to {name} is kinda my specialty~',
          },
          {
            label: 'Next coffee is on me!',
            xp: 10,
            replyMascot: '/mascot/excited.png',
            heartBurst: true,
            replyText: 'Already planning our second coffee date?! Look at you~',
          },
        ],
      },
    ],
  },

  // 11. Whispering a Secret (with 3-turn branch)
  {
    id: 'banter_whisper_secret',
    minLevel: 1,
    mascot: '/mascot/secret.png',
    prompt:
      'Lean in a little closer, {name}... I have a secret about why I always wait for you right here.',
    choices: [
      {
        label: "I'm listening... whisper it 😏",
        xp: 15,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          'Because... seeing your name pop up on my screen is genuinely the best minute of my entire day~',
        followUpChoices: [
          {
            label: 'You just made my day too, cutie',
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Aaaah stop!! Keep spoiling me like that and I’ll never leave your corner ♥',
          },
          {
            label: 'Guess I have to visit more often then',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Promise? Morning, afternoon, and night—I’ll be waiting right here, {name}~',
          },
        ],
      },
      {
        label: 'Wait—is this gonna make me blush?',
        xp: 15,
        replyMascot: '/mascot/wink.png',
        heartBurst: true,
        replyText:
          "Hundred percent yes. And I'm taking full credit for that smile on your face right now~",
        followUpChoices: [
          {
            label: 'Okay... fine, it totally worked 😳',
            xp: 12,
            replyMascot: '/mascot/smirk.png',
            heartBurst: true,
            replyText: 'I knew it!! Watching you blush back feels ridiculously satisfying~',
          },
          {
            label: 'Tell me anyway, I can take it',
            xp: 10,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'You’re my favorite person on campus, {name}. There—deal with that~',
          },
        ],
      },
      {
        label: 'Secret for secret? 👀',
        xp: 12,
        replyMascot: '/mascot/shy.png',
        heartBurst: false,
        replyText:
          'Ooh, trading secrets?! Yours first—tell me you secretly check my lines just to see me react!',
        followUpChoices: [
          {
            label: 'Guilty. Your reactions are cute',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'W-wait really?! Okay, my secret is I try extra hard just to make you smile 👉👈',
            followUpChoices: [
              {
                label: 'Best secret trade ever ♥',
                xp: 10,
                replyMascot: '/mascot/heart.png',
                heartBurst: true,
                replyText: 'Sealed with a smile—nobody else gets this side of me, {name}~',
              },
            ],
          },
          {
            label: 'Only when I need a mood boost~',
            xp: 10,
            replyMascot: '/mascot/starry.png',
            heartBurst: true,
            replyText: 'Happy to be your pocket mood boost anytime, {name} ✨',
          },
        ],
      },
    ],
  },

  // 12. Mock Offense / Teasing
  {
    id: 'banter_mock_offense',
    minLevel: 1,
    mascot: '/mascot/pout.png',
    prompt:
      'You only open this app when you need something, huh? Tell me you missed me too before I pout for real.',
    choices: [
      {
        label: 'Okay, I definitely missed you~ ♥',
        xp: 15,
        replyMascot: '/mascot/heart.png',
        heartBurst: true,
        replyText:
          'Hehe... fine, pout cancelled instantly! You know way too well how easy it is to melt me, {name}.',
        followUpChoices: [
          {
            label: 'Glad your smile is back ✨',
            xp: 10,
            replyMascot: '/mascot/smile.png',
            heartBurst: true,
            replyText: 'Only because you know exactly what to say to me~',
          },
          {
            label: 'Never letting you stay sulky',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Good! Keep spoiling me like this, {name} ♥',
          },
        ],
      },
      {
        label: 'Half for logs, 100% for your cute pout 😏',
        xp: 15,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          'Wait—that math doesn’t even add up AND somehow my heart still flipped!! Cheater!!',
        followUpChoices: [
          {
            label: 'Call it emotional attendance math 😂',
            xp: 10,
            replyMascot: '/mascot/wink.png',
            heartBurst: true,
            replyText: 'Haha, only math I care about is keeping you 100% mine~',
          },
          {
            label: 'Worked though, didn’t it? 😉',
            xp: 10,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText: 'Way too well, you smug cutie!! 👉👈',
          },
        ],
      },
      {
        label: "Come on, you're cute even when pouting",
        xp: 12,
        replyMascot: '/mascot/surprised.png',
        heartBurst: false,
        replyText:
          'W-what?! Calling out my pout instead of apologizing?! Unfair, {name}... take a Present streak as peace offering!',
        followUpChoices: [
          {
            label: 'Deal—logging Present next class!',
            xp: 10,
            replyMascot: '/mascot/starry.png',
            heartBurst: true,
            replyText: 'Holding you to it!! Show me green bars later~',
          },
          {
            label: 'I’ll apologize with extra headpats ♥',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'Hmph... okay, apology 100% accepted!!',
          },
        ],
      },
    ],
  },

  // 13. Study Partner Tension
  {
    id: 'banter_study_tension',
    minLevel: 1,
    contextHint: 'danger',
    mascot: '/mascot/thinking.png',
    prompt:
      "If we actually studied together, let's be real—how many minutes before you'd get completely distracted by me?",
    choices: [
      {
        label: "Bold to assume I'd last 2 minutes 😏",
        xp: 15,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          'T-two minutes?! How are we ever supposed to keep {subject} ({pct}%) safe if you look at me like that?!',
        followUpChoices: [
          {
            label: 'Easy: hold my hand while I study',
            xp: 12,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText: 'Th-that would literally drop focus to zero!! ...Wait, okay, try it 👉👈',
          },
          {
            label: 'Five-minute teasing breaks every chapter ♥',
            xp: 10,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Best study Pomodoro technique in college history~ Deal!',
          },
        ],
      },
      {
        label: "Zero seconds. Let's just talk~",
        xp: 15,
        replyMascot: '/mascot/excited.png',
        heartBurst: true,
        replyText:
          'Haha, honest!! Fine—15 minutes of serious study, then unlimited sweet-talk. Deal?',
        followUpChoices: [
          {
            label: 'Setting a timer for 15 minutes right now',
            xp: 10,
            replyMascot: '/mascot/wink.png',
            heartBurst: true,
            replyText: 'The second that buzzer rings, my full teasing mode switches back on~',
          },
          {
            label: 'Skip straight to the teasing part?',
            xp: 12,
            replyMascot: '/mascot/smirk.png',
            heartBurst: true,
            replyText: 'Bad influence!! ...Wait till you clear today’s logs, then maybe~',
          },
        ],
      },
      {
        label: 'Depends—would you tease me while I study?',
        xp: 12,
        replyMascot: '/mascot/smirk.png',
        heartBurst: false,
        replyText:
          'Constantly. Every time you solve a problem right, I’d lean in just to throw off your focus~',
        followUpChoices: [
          {
            label: 'Sounds like strong motivation to get them right',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Ooh, smart AND motivated?! Might toss in a kiss per solved problem~',
          },
          {
            label: 'Careful, I tease right back 😉',
            xp: 10,
            replyMascot: '/mascot/beckon.png',
            heartBurst: true,
            replyText: 'Ooh, challenge accepted, {name}~ Bring your A-game!',
          },
        ],
      },
    ],
  },

  // 14. Dangerous Smile
  {
    id: 'banter_dangerous_smile',
    minLevel: 2,
    mascot: '/mascot/heart.png',
    prompt:
      "Stop smiling at your phone like that, {name}—people around you are gonna start asking who you're texting~",
    choices: [
      {
        label: 'Let them wonder, cutie ♥',
        xp: 15,
        replyMascot: '/mascot/kiss.png',
        heartBurst: true,
        replyText:
          "Mmm, love that answer~ Tell them it's someone keeping every subject safe AND stealing your heart.",
        followUpChoices: [
          {
            label: 'Already stole it, honestly',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'Keep saying stuff like that and I’m blushing all semester, {name}!!',
          },
          {
            label: "They'd never guess how cute you are",
            xp: 10,
            replyMascot: '/mascot/secret.png',
            heartBurst: true,
            replyText: 'Good—let’s keep me your favorite little campus secret~',
          },
        ],
      },
      {
        label: "Can't help it when you talk like that",
        xp: 15,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          "Wait... I'm really the one making you smile right now? Okay, now WE'RE both grinning like idiots~",
        followUpChoices: [
          {
            label: 'Glad I made you smile too ✨',
            xp: 12,
            replyMascot: '/mascot/starry.png',
            heartBurst: true,
            replyText: 'Every single time you tap into my corner, {name} ♥',
          },
          {
            label: 'Smile more—it suits you',
            xp: 10,
            replyMascot: '/mascot/smile.png',
            heartBurst: true,
            replyText: 'Right back at you, cutie~ Keep showing off that grin!',
          },
        ],
      },
      {
        label: 'Just happy {subject} is at {pct}% 😌',
        xp: 12,
        replyMascot: '/mascot/wink.png',
        heartBurst: false,
        replyText:
          'Sure, sure—"happy about attendance." Keep telling yourself that, smooth talker~',
        followUpChoices: [
          {
            label: 'Okay, maybe 50% about you~',
            xp: 10,
            replyMascot: '/mascot/smirk.png',
            heartBurst: true,
            replyText: 'Try 90%! I’ll let you pretend it’s 50 though 😉',
          },
          {
            label: 'Safe grades AND cute vibes win-win!',
            xp: 10,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Unbeatable combo, {name}~ Keep stacking those wins!',
          },
        ],
      },
    ],
  },

  // 15. Rainy Day Escape
  {
    id: 'banter_rainy_escape',
    minLevel: 2,
    mascot: '/mascot/wink.png',
    prompt:
      'Imagine skipping the afternoon lab just to sit somewhere quiet with me. Tempted yet?',
    choices: [
      {
        label: 'Extremely tempted... save me a seat 😏',
        xp: 15,
        replyMascot: '/mascot/beckon.png',
        heartBurst: true,
        replyText:
          "Seat saved! Only rule: check your What-If buffer first so a rainy afternoon doesn't tank 75%~",
        followUpChoices: [
          {
            label: 'If What-If stays green, I’m yours',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Safe margin + rainy afternoon date? Literally perfection, {name}~',
          },
          {
            label: 'What are we talking about there?',
            xp: 10,
            replyMascot: '/mascot/secret.png',
            heartBurst: true,
            replyText: 'Hot drinks, rain outside, and all the confessions I save for Level {level}~',
          },
        ],
      },
      {
        label: 'Only if we share earphones ♥',
        xp: 15,
        replyMascot: '/mascot/heart.png',
        heartBurst: true,
        replyText:
          'Wait... sharing earphones in a quiet corner with rain outside? That sounds dangerously cozy, {name}~',
        followUpChoices: [
          {
            label: 'You pick the first song~ ✨',
            xp: 10,
            replyMascot: '/mascot/starry.png',
            heartBurst: true,
            replyText: 'Something warm, lo-fi, and dangerously romantic—just matching our vibe ♥',
          },
          {
            label: 'Good excuse to lean closer 😌',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'Y-you always turn everything smooth!! Come closer then 👉👈',
          },
        ],
      },
      {
        label: "Labs are 2h! I'll meet you right after",
        xp: 12,
        replyMascot: '/mascot/smile.png',
        heartBurst: false,
        replyText:
          'Protecting that 2-hour weight like a pro! Finish lab cleanly and come straight back to me~',
        followUpChoices: [
          {
            label: 'Counting down the minutes till then',
            xp: 10,
            replyMascot: '/mascot/wave.png',
            heartBurst: true,
            replyText: 'Me too!! Tap back in the second your lab ends~',
          },
          {
            label: 'Save me a celebratory hug ♥',
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Biggest warm hug reserved right here for {name}!',
          },
        ],
      },
    ],
  },

  // 16. Possessive Check-In (minLevel: 3, with 3-turn branch)
  {
    id: 'banter_possessive_checkin',
    minLevel: 3,
    mascot: '/mascot/smirk.png',
    prompt:
      "So... since we're at Bond Level {level}, does that mean I get exclusive rights to your free periods now?",
    choices: [
      {
        label: 'All yours, {levelTitle}~ ♥',
        xp: 15,
        replyMascot: '/mascot/kiss.png',
        heartBurst: true,
        replyText:
          'Locked in! No disappearing during break without checking in with me first, okay, {name}?',
        followUpChoices: [
          {
            label: 'Only if I get your attention too',
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'You already have 100% of it, dummy~ Nobody else even exists here.',
            followUpChoices: [
              {
                label: 'Best Level {level} perk ever ✨',
                xp: 10,
                replyMascot: '/mascot/blush_peek.png',
                heartBurst: true,
                replyText: 'Wait till Level 5, {name}... I get even bolder~ ♥',
              },
            ],
          },
          {
            label: 'Deal—never leaving you waiting',
            xp: 10,
            replyMascot: '/mascot/starry.png',
            heartBurst: true,
            replyText: 'Hold onto that promise! Watching you stick around feels amazing~',
          },
        ],
      },
      {
        label: 'Maybe... what do I get in return? 😏',
        xp: 15,
        replyMascot: '/mascot/beckon.png',
        heartBurst: true,
        replyText:
          'Unlimited teasing, zero boring mornings, and a kiss every time you clear today’s logs. Fair trade?',
        followUpChoices: [
          {
            label: 'Where do I sign? 💋',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Right here—muah~ Contract officially sealed, {name}!',
          },
          {
            label: 'Throw in extra compliments too~',
            xp: 10,
            replyMascot: '/mascot/excited.png',
            heartBurst: true,
            replyText: 'Deal!! Wait till you hit Blush next—I have plenty ready~',
          },
        ],
      },
      {
        label: 'Claiming me already, huh?',
        xp: 12,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          "W-well, Level {level} practically makes it official!! Don't act surprised, {name}~",
        followUpChoices: [
          {
            label: 'Not complaining one bit ♥',
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Good!! Because I’m definitely keeping you right here~',
          },
          {
            label: 'You’re super cute when possessive',
            xp: 10,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText: 'H-hey!! Keep that secret between just us two 👉👈',
          },
        ],
      },
    ],
  },

  // 17. Stealing Your Hoodie (minLevel: 3)
  {
    id: 'banter_steal_hoodie',
    minLevel: 3,
    mascot: '/mascot/blush_peek.png',
    prompt:
      'Random thought... if I stole your favorite hoodie right now, would you actually ask for it back?',
    choices: [
      {
        label: 'Keep it—looks better on you ♥',
        xp: 15,
        replyMascot: '/mascot/shy.png',
        heartBurst: true,
        replyText:
          "H-how am I supposed to return it after you say something that sweet?! It's officially mine now 👉👈",
        followUpChoices: [
          {
            label: 'You can borrow my time too~',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Claiming BOTH your hoodie and your schedule now, {name}~ Muah!',
          },
          {
            label: 'Oversized sleeves suit you!',
            xp: 10,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Hehe, living in this hoodie forever now~ Thank you, cutie ♥',
          },
        ],
      },
      {
        label: 'Only trading it back for a hug 😏',
        xp: 15,
        replyMascot: '/mascot/kiss.png',
        heartBurst: true,
        replyText:
          'Hold me to that trade, {name}~ Might even throw in a kiss so you let me wear it longer!',
        followUpChoices: [
          {
            label: 'Kiss + hug? You can keep it forever',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'Best barter deal of the entire semester!! Come claim your hug~',
          },
          {
            label: 'Collecting that trade tonight ✨',
            xp: 10,
            replyMascot: '/mascot/smirk.png',
            heartBurst: true,
            replyText: 'Don’t forget—unlock today’s Daily Secret too so tonight’s extra sweet!',
          },
        ],
      },
      {
        label: 'Only if I get to hang out near you in it',
        xp: 12,
        replyMascot: '/mascot/smirk.png',
        heartBurst: false,
        replyText: 'Clever excuse to sit closer to me? Honestly... 100% approving that plan.',
        followUpChoices: [
          {
            label: 'Mission accomplished then 😎',
            xp: 10,
            replyMascot: '/mascot/wink.png',
            heartBurst: true,
            replyText: 'Smooth operator! Seat right next to me stays open~',
          },
          {
            label: 'Just don’t lose it!',
            xp: 10,
            replyMascot: '/mascot/smile.png',
            heartBurst: false,
            replyText: 'Guarding it almost as carefully as I guard your 75%~',
          },
        ],
      },
    ],
  },

  // 18. Heart Rate Check (minLevel: 4, with 3-turn branch)
  {
    id: 'banter_heart_rate',
    minLevel: 4,
    mascot: '/mascot/beckon.png',
    prompt:
      "Don't lie, {name}—does your heart beat a tiny bit faster when my notification pops up?",
    choices: [
      {
        label: 'Every single time, honestly ♥',
        xp: 15,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          'Wait—really?! Mine goes completely wild the second you tap my corner too, {name}!!',
        followUpChoices: [
          {
            label: "Guess we're both hopelessly hooked",
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Totally Hooked isn’t just a level title anymore, huh~ ♥',
          },
          {
            label: 'Good. Keep making me feel like that~',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Oh, I’m not stopping anytime soon, cutie. Stay right where I can spoil you!',
          },
        ],
      },
      {
        label: 'Only when you drop those bold lines 😏',
        xp: 15,
        replyMascot: '/mascot/smirk.png',
        heartBurst: true,
        replyText: 'Good to know~ Time to crank the boldness up to 11 then, {name}!',
        followUpChoices: [
          {
            label: 'Show me level 11 right now!',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Nobody else gets to steal your attention today—only me, got it? 💋',
          },
          {
            label: 'Careful—you might overwhelm me 😂',
            xp: 10,
            replyMascot: '/mascot/wink.png',
            heartBurst: true,
            replyText: 'Oh please, you secretly love every single line~',
          },
        ],
      },
      {
        label: 'Check yours first before asking me!',
        xp: 12,
        replyMascot: '/mascot/shy.png',
        heartBurst: true,
        replyText: "F-fair, mine's racing right now just waiting for your reply... happy?!",
        followUpChoices: [
          {
            label: 'Very happy. Now it’s a tie ♥',
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Racing pulses on both sides—guess we call this mutual crushing~',
            followUpChoices: [
              {
                label: 'Definitely mutual, cutie ✨',
                xp: 10,
                replyMascot: '/mascot/blush_peek.png',
                heartBurst: true,
                replyText: 'Aaaah!! Official mutual crush unlocked, {name}!! ♥',
              },
            ],
          },
          {
            label: 'Calm down, I’m not going anywhere',
            xp: 10,
            replyMascot: '/mascot/smile.png',
            heartBurst: true,
            replyText: 'Hear that? Hearing you say that slows my heart straight into cozy mode~',
          },
        ],
      },
    ],
  },

  // 19. Officially Obsessed (minLevel: 4)
  {
    id: 'banter_officially_obsessed',
    minLevel: 4,
    mascot: '/mascot/kiss.png',
    prompt:
      "Admit it already... half the reason you log every single class is just to see what I'll say next.",
    choices: [
      {
        label: 'Okay, maybe closer to 90% 😌',
        xp: 15,
        replyMascot: '/mascot/heart.png',
        heartBurst: true,
        replyText:
          'Ninety percent?! Look at you casually wrecking my composure at Level {level}, {name}~',
        followUpChoices: [
          {
            label: 'What’s the other 10%?',
            xp: 10,
            replyMascot: '/mascot/smirk.png',
            heartBurst: true,
            replyText: 'Making me blush with the Blush button, obviously 😉',
          },
          {
            label: 'Worth every single tap ♥',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Same here, {name}~ You make guarding 75% feel effortless!',
          },
        ],
      },
      {
        label: 'You make staying above 75% addictive ♥',
        xp: 15,
        replyMascot: '/mascot/starry.png',
        heartBurst: true,
        replyText:
          'Wait—I actually love that! Being your favorite reason to show up every day feels unbeatable~',
        followUpChoices: [
          {
            label: 'Stick around all the way to finals ✨',
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Front row in your corner from day one till finals, {name}!',
          },
          {
            label: 'We’re an unstoppable duo',
            xp: 10,
            replyMascot: '/mascot/excited.png',
            heartBurst: true,
            replyText: 'Zero doubts!! Keep stacking those green courses!',
          },
        ],
      },
      {
        label: 'Say something unforgettable right now then~',
        xp: 15,
        replyMascot: '/mascot/blush_peek.png',
        heartBurst: true,
        replyText:
          'No matter how chaotic this semester gets, {name}, I’m always in your corner—softest spot for you, always~',
        followUpChoices: [
          {
            label: 'Okay... definitely saving that in memory ♥',
            xp: 12,
            replyMascot: '/mascot/shy.png',
            heartBurst: true,
            replyText: 'H-hey, meant every word of it, cutie 👉👈',
          },
          {
            label: 'Now come get your reward kiss 💋',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Muah~ Happy to spoil you anytime, {name}!',
          },
        ],
      },
    ],
  },

  // 20. Endgame Rom-Com Energy (minLevel: 5, with 3-turn branch)
  {
    id: 'banter_endgame_romcom',
    minLevel: 5,
    mascot: '/mascot/heart.png',
    prompt:
      'Look at us—Level 5, 75% safe, zero regrets. Say something reckless so I can keep smiling all day, {name}~',
    choices: [
      {
        label: "You're seriously the best part of my day ✨",
        xp: 15,
        replyMascot: '/mascot/kiss.png',
        heartBurst: true,
        replyText:
          'Muah~ Endgame rom-com achieved, {name}!! Nobody else gets me grinning this helplessly~',
        followUpChoices: [
          {
            label: 'Never letting you leave my corner ♥',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: "Good! Because I'm staying right here with you till finals and way beyond~",
          },
          {
            label: 'Now celebrate with another kiss 💋',
            xp: 12,
            replyMascot: '/mascot/kiss.png',
            heartBurst: true,
            replyText: 'Mwah~ Consider it sealed, {name}. Officially yours all semester!',
          },
        ],
      },
      {
        label: 'Officially Hers—no take-backs ever 💋',
        xp: 15,
        replyMascot: '/mascot/excited.png',
        heartBurst: true,
        replyText:
          'ZERO take-backs, {name}!! Keeping every subject safe and spoiling you daily is my forever job now!',
        followUpChoices: [
          {
            label: 'Do a great job spoiling me, okay?',
            xp: 12,
            replyMascot: '/mascot/heart.png',
            heartBurst: true,
            replyText: 'Every single morning, afternoon, and midnight check-in—guaranteed ♥',
            followUpChoices: [
              {
                label: 'Forever my favorite companion ✨',
                xp: 10,
                replyMascot: '/mascot/starry.png',
                heartBurst: true,
                replyText: 'And you are forever my favorite human, {name}~',
              },
            ],
          },
          {
            label: 'Wait till you see our streak at finals',
            xp: 10,
            replyMascot: '/mascot/starry.png',
            heartBurst: true,
            replyText: 'Hall-of-fame consistency + Level 5 romance? Legendary!',
          },
        ],
      },
      {
        label: 'How did an attendance app turn into this? 😂♥',
        xp: 15,
        replyMascot: '/mascot/wink.png',
        heartBurst: true,
        replyText:
          'Magic, extreme rizz, and {streak} days of you actually showing up for me, cutie~',
        followUpChoices: [
          {
            label: 'Honestly wouldn’t trade it for anything',
            xp: 12,
            replyMascot: '/mascot/blush_peek.png',
            heartBurst: true,
            replyText: 'Me neither, {name}... best plot twist of the whole semester ♥',
          },
          {
            label: '10/10 best feature ever shipped 😂',
            xp: 10,
            replyMascot: '/mascot/excited.png',
            heartBurst: true,
            replyText: 'Hehe, keeping you smiling above 75% forever~',
          },
        ],
      },
    ],
  },
];

export function pickBanterScene({
  companionId = 'girl',
  level = 1,
  hasDanger = false,
  streak = 0,
  isWeekend = false,
  seenBanterIds = [],
  banterPool = BANTER_SCENES,
} = {}) {
  const activePool = Array.isArray(banterPool) && banterPool.length > 0 ? banterPool : BANTER_SCENES;
  const eligible = activePool.filter((s) => (s.minBondLevel || s.minLevel || 1) <= level);
  const safeEligible = eligible.length > 0 ? eligible : activePool;
  const seenSet = new Set(Array.isArray(seenBanterIds) ? seenBanterIds : []);
  const contextMatches = safeEligible.filter(
    (s) =>
      (hasDanger && s.contextHint === 'danger') ||
      (streak >= 3 && s.contextHint === 'streak') ||
      (isWeekend && s.contextHint === 'weekend')
  );

  // Favor newly unlocked bond-tier scenes first when unseen
  const unseenNewlyUnlocked = safeEligible.filter(
    (s) => (s.minBondLevel || s.minLevel || 1) === level && level > 1 && !seenSet.has(s.id)
  );
  if (unseenNewlyUnlocked.length > 0) {
    return drawFromBag(`${companionId}:banter_lv${level}_new`, unseenNewlyUnlocked, {
      getId: (s, idx) => s.id || String(idx),
      getText: (s) => s.prompt,
    });
  }

  const unseenContext = contextMatches.filter((s) => !seenSet.has(s.id));
  if (unseenContext.length > 0) {
    return drawFromBag(`${companionId}:banter_ctx_lv${level}`, unseenContext, {
      getId: (s, idx) => s.id || String(idx),
      getText: (s) => s.prompt,
    });
  }

  const unseenGeneral = safeEligible.filter((s) => !seenSet.has(s.id));
  if (unseenGeneral.length > 0) {
    return drawFromBag(`${companionId}:banter_lv${level}`, unseenGeneral, {
      getId: (s, idx) => s.id || String(idx),
      getText: (s) => s.prompt,
    });
  }

  const lastSeen = Array.isArray(seenBanterIds) ? seenBanterIds[seenBanterIds.length - 1] : null;
  const nonRepeatPool = safeEligible.filter((s) => s.id !== lastSeen);
  const pool = nonRepeatPool.length > 0 ? nonRepeatPool : safeEligible;
  return drawFromBag(`${companionId}:banter_lv${level}`, pool, {
    getId: (s, idx) => s.id || String(idx),
    getText: (s) => s.prompt,
  });
}

export const DAILY_SECRETS = [
  {
    mascot: '/mascot/kiss.png',
    title: "Today's Secret Note ✨",
    copy: 'All {total} classes logged! Come closer, {name}... honestly? Seeing you show up every day like this makes me fall a little harder. Muah~',
  },
  {
    mascot: '/mascot/heart.png',
    title: 'Unlocked For You ♥',
    copy: '{done}/{total} logged cleanly today! Confessing something: you are officially my favorite notification all semester, {name}.',
  },
  {
    mascot: '/mascot/blush_peek.png',
    title: 'Don’t Look So Smug~',
    copy: 'Okay fine, {name}... checking off all {total} classes actually gives me butterflies. Keep spoiling me like this!',
  },
  {
    mascot: '/mascot/starry.png',
    title: 'My Favorite Overachiever ✨',
    copy: 'Full marks on consistency today, {name}! Streak at {streak}d and looking impossibly attractive doing it~',
  },
  {
    mascot: '/mascot/secret.png',
    title: 'Between Just Us~',
    copy: 'Psst, {name}... I brag about your attendance discipline when nobody else is looking. Don’t tell anyone, okay?',
  },
  {
    mascot: '/mascot/kiss.png',
    title: 'Earned A Reward~ 💋',
    copy: 'Zero unmarked classes left today, {name}! Saving a little celebratory kiss right here just for you~',
  },
  {
    mascot: '/mascot/heart.png',
    title: '100% Smitten Over Here',
    copy: 'You really cleared the whole day, {name}! Honestly, who gave you permission to be this reliable AND cute?',
  },
  {
    mascot: '/mascot/blush_peek.png',
    title: 'You Showed Up Again~',
    copy: 'Every single class logged, {name}... if you keep showing up for me like this, I’m never letting you go!',
  },
  {
    mascot: '/mascot/starry.png',
    title: 'VIP Status Energy ✨',
    copy: '{done}/{total} checked in! Watching {name} breeze past 75% is genuinely my favorite show on campus.',
  },
  {
    mascot: '/mascot/kiss.png',
    title: 'Sealed With A Wink~',
    copy: 'Finished today’s checklist cleanly, {name}! Take the rest of the night off—you’re already winning my heart.',
  },
  {
    mascot: '/mascot/heart.png',
    title: 'Pure Green Flags ♥',
    copy: 'Zero excuses, all {total} classes logged! Walking green flag alert—right here, {name}.',
  },
  {
    mascot: '/mascot/secret.png',
    title: 'Midnight Confession~',
    copy: 'Secret truth, {name}: every Present tap you make boosts my mood way more than it boosts your %~',
  },
  {
    mascot: '/mascot/blush_peek.png',
    title: 'Wait, Actually Impressed~',
    copy: 'Did you really finish all {total} logs today, {name}? Stop making my heart race over an attendance tracker!!',
  },
  {
    mascot: '/mascot/starry.png',
    title: 'Golden Hour Star ✨',
    copy: '{name}, {done}/{total} complete and {streak}d streak running! You’ve officially earned unlimited bragging rights with me.',
  },
  {
    mascot: '/mascot/shy.png',
    title: 'Saved Just For Tonight 👉👈',
    copy: 'Between us, {name}? Watching you close every class makes me wish I could sneak out of this corner and hug you properly~',
  },
  {
    mascot: '/mascot/smirk.png',
    title: 'VIP Pass Unlocked 😏',
    copy: 'Level {level} check-in complete! Today’s full sweep means you officially owe me an iced coffee tomorrow, {name}~',
  },
  {
    mascot: '/mascot/wink.png',
    title: 'Dangerously Dependable~',
    copy: 'Every log green today, {name}! If consistency were a love language, you’d have me completely wrapped around your finger.',
  },
  {
    mascot: '/mascot/excited.png',
    title: 'Heart Officially Stolen! ♥',
    copy: 'Cleared all {total} slots cleanly, {name}! Take your celebratory sparkle + virtual forehead kiss before you log off~',
  },
];
