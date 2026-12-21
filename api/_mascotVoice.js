/**
 * api/_mascotVoice.js
 *
 * Shared voice bible, 14-day rotating campus themes, anti-friend-zone / anti-AI banlist,
 * sprite validation, and context sanitization for `/api/mascot-daily` & `/api/mascot-chat`.
 */

export const VALID_MASCOT_SPRITE_KEYS = [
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

export const VALID_SPRITE_SET = new Set(VALID_MASCOT_SPRITE_KEYS);

export const DAILY_CAMPUS_THEMES = [
  { id: 'early_coffee_bet', label: '8 AM caffeine & owing each other cold coffee' },
  { id: 'back_bench_conspiracy', label: 'saving the back-row seat & lingering glances' },
  { id: 'canteen_treat', label: 'betting iced coffee/samosas on showing up today' },
  { id: 'rainy_bunk_temptation', label: 'lazy weather vs. staying close & above 75%' },
  { id: 'lab_partner_energy', label: 'practical lab teamwork & teasing sparks' },
  { id: 'midnight_overthink', label: 'late-night screen glow & staying up talking' },
  { id: 'front_row_dare', label: 'daring them to actually show up & catch your eye' },
  { id: 'exam_countdown_tension', label: 'Mid-Sem/End-Sem prep tension & rewards' },
  { id: 'weekend_countdown', label: 'surviving Thursday/Friday lectures together' },
  { id: 'attendance_redemption', label: 'comeback charm & winning back your favor' },
  { id: 'rival_energy', label: 'playful tension over who folds first' },
  { id: 'campus_walk', label: 'golden-hour post-class walk energy' },
  { id: 'secret_admiration', label: 'bold compliments barely disguised as teasing' },
  { id: 'proxy_temptation', label: 'teasing about proxies vs. wanting them there in person' },
];

export const DAILY_THEME_IDS = DAILY_CAMPUS_THEMES.map((t) => t.id);

export const STYLE_ANCHORS_GIRL = [
  '"You\'re dangerously attractive when you actually keep your word on {subject}, {name}." (sprite: wink)',
  '"Bunking {subject} already? Tell me you ditched just to stare at me instead—" (sprite: smirk)',
  '"Two bunks and zero heads-up? Careful, {name}, I get jealous way faster than you think." (sprite: jealous)',
  '"Okay jokes aside, sit in class tomorrow—I\'m not letting you take a W grade when I\'m waiting in the front row." (sprite: pout)',
  '"Keep talking like that and I\'m stealing your attention all evening—don\'t test me." (sprite: kiss)',
  '"Still awake at 1 AM? You know I\'m terrible at telling you to sleep when you\'re actually here talking to me." (sprite: blush_peek)',
  '"Slept in again, {name}? Admit it—you just like making me pout till you make it up to me." (sprite: smirk)',
  'Banter example -> opening: "Wanna make a deal, {name}? First one to look away in class owes the other cold coffee. And I never lose." | options: ["I\'d lose on purpose" -> "Oh, so you\'re playing dirty now? My ears are literally burning.", "Make me show up" -> "Bet. Front row tomorrow, and I\'m holding you to it."]',
];

export const STYLE_ANCHORS_BOY = [
  '"Saved your seat right next to me in {subject}, {name}—if you bail, you owe me coffee and an explanation." (sprite: smirk)',
  '"Marked Present! Honestly, walking into class hits ten times harder when you\'re actually there." (sprite: smile)',
  '"Sneaking off from {subject} with a safe margin? Bold—next time take me with you or I\'m pouting." (sprite: wink)',
  '"Okay jokes aside, lock in on {subject} ({pct}%) tomorrow—I\'m not watching you lose eligibility when I\'m right here." (sprite: pout)',
  '"Say that one more time with a straight face, {name}. Give a guy a two-second warning before wrecking his composure." (sprite: blush_peek)',
  '"Still up this late? Tell me you\'re checking your 8 AM and not staying awake just to mess with my sleep schedule." (sprite: sleepy)',
  '"Slept in again? You\'re lucky I think that excuse is half-cute—still owing me one tomorrow." (sprite: jealous)',
  'Banter example -> opening: "Saved you the back-row seat again, {name}... though if you keep smirking like that, neither of us takes notes." | options: ["Who came for notes?" -> "Say that quieter before the prof turns around...", "Owe you coffee?" -> "Already grabbed an extra one on the way—don\'t waste it."]',
];

export const ANTI_AI_BANLIST = [
  'great job',
  'keep up the good work',
  'keep up the great work',
  "you've got this",
  'you have got this',
  'stay on track',
  'stay consistent',
  'stay disciplined',
  'consistency is key',
  'academic success',
  'remember your goals',
  "let's crush today",
  'lets crush today',
  'impressive dedication',
  'your attendance percentage is currently',
  'keep striving',
  'proud of your progress',
  'stay committed',
  'remember to attend',
  'as an ai',
  'as a language model',
  'study buddy',
];

const BANNED_WORD_RE = /\b(bro|buddy|pal|mate|friend|flirt|flirting|flirty|flirts|flirted)\b/i;
const MARKDOWN_ARTIFACT_RE = /(```|\*\*|__|^\s*[-*#>]|\[\w+\]\(https?:|^\s*[{[]|[\r\n])/;

export function sanitizeShortText(value, maxLen = 24, fallback = '') {
  const cleaned = String(value || '')
    .replace(/[\r\n\t\u0000-\u001F\u007F]/g, ' ')
    .replace(/[`${}<>\\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
  return cleaned || fallback;
}

export function clampNumber(value, min, max, fallback) {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.round(num)));
}

export function sanitizeSpriteKey(rawSprite) {
  const clean = String(rawSprite || '')
    .trim()
    .replace(/^\/?mascot\/(?:boy\/)?/, '')
    .replace(/\.png$/i, '');
  return VALID_SPRITE_SET.has(clean) ? clean : 'smile';
}

export function cleanLineCopy(raw) {
  return String(raw || '')
    .replace(/\s+/g, ' ')
    .replace(/^["']|["']$/g, '')
    .trim();
}

export function hasBannedOrMalformedText(raw, maxLen = 175) {
  if (typeof raw !== 'string') return true;
  const trimmed = raw.trim();
  if (trimmed.length < 6 || trimmed.length > maxLen) return true;
  if (MARKDOWN_ARTIFACT_RE.test(trimmed)) return true;
  const lower = trimmed.toLowerCase();
  if (ANTI_AI_BANLIST.some((phrase) => lower.includes(phrase))) return true;
  if (BANNED_WORD_RE.test(trimmed)) return true;
  return false;
}

export function sanitizeMemorySummary(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const mostBunkedSubject =
    raw.mostBunkedSubject && typeof raw.mostBunkedSubject === 'object' && raw.mostBunkedSubject.code
      ? {
          code: sanitizeShortText(raw.mostBunkedSubject.code, 20, ''),
          count: clampNumber(raw.mostBunkedSubject.count, 1, 99, 1),
        }
      : null;
  const lastBunked =
    raw.lastBunked && typeof raw.lastBunked === 'object' && raw.lastBunked.code
      ? {
          code: sanitizeShortText(raw.lastBunked.code, 20, ''),
          date: sanitizeShortText(raw.lastBunked.date, 12, ''),
        }
      : null;
  const topExcuse =
    raw.topExcuse && typeof raw.topExcuse === 'object' && raw.topExcuse.key
      ? {
          key: sanitizeShortText(raw.topExcuse.key, 24, ''),
          count: clampNumber(raw.topExcuse.count, 1, 99, 1),
        }
      : typeof raw.topExcuse === 'string' && raw.topExcuse.trim()
      ? { key: sanitizeShortText(raw.topExcuse, 24, ''), count: 1 }
      : null;

  const rememberedFacts = Array.isArray(raw.rememberedFacts)
    ? raw.rememberedFacts
        .slice(0, 8)
        .map((f) => sanitizeShortText(typeof f === 'string' ? f : f?.text, 64, ''))
        .filter(Boolean)
    : [];

  const yesterdaySummary =
    raw.yesterdaySummary && typeof raw.yesterdaySummary === 'object'
      ? {
          date: sanitizeShortText(raw.yesterdaySummary.date, 12, ''),
          presentCount: clampNumber(raw.yesterdaySummary.presentCount, 0, 20, 0),
          absentCount: clampNumber(raw.yesterdaySummary.absentCount, 0, 20, 0),
          skippedSubjects: Array.isArray(raw.yesterdaySummary.skippedSubjects)
            ? raw.yesterdaySummary.skippedSubjects
                .slice(0, 5)
                .map((s) => sanitizeShortText(s, 20, ''))
                .filter(Boolean)
            : [],
        }
      : null;

  const activeBet =
    raw.activeBet && typeof raw.activeBet === 'object' && raw.activeBet.subjectName
      ? {
          subjectName: sanitizeShortText(raw.activeBet.subjectName, 28, ''),
          slotTime: sanitizeShortText(raw.activeBet.slotTime, 20, ''),
          status: sanitizeShortText(raw.activeBet.status, 12, 'pending'),
        }
      : null;

  return {
    mostBunkedSubject: mostBunkedSubject?.code ? mostBunkedSubject : null,
    lastBunked: lastBunked?.code ? lastBunked : null,
    topExcuse,
    rememberedFacts,
    yesterdaySummary,
    activeBet,
    daysAway: clampNumber(raw.daysAway, 0, 365, 0),
    savedFromDanger: clampNumber(raw.savedFromDangerCount ?? raw.savedFromDanger, 0, 99, 0),
    sameDayBunkCount: clampNumber(raw.sameDayBunkCount, 0, 20, 0),
    recentOpenings: Array.isArray(raw.recentOpenings)
      ? raw.recentOpenings
          .slice(0, 15)
          .map((s) => sanitizeShortText(s, 48, ''))
          .filter(Boolean)
      : [],
  };
}

const MOOD_DIRECTIVES = {
  protective:
    'CURRENT MOOD (protective): Drop playful roasting for close, warm, protective crush energy—remind them you actually want them safe above 75% and sitting near you tomorrow.',
  missed_you:
    'CURRENT MOOD (missed_you): Playfully needy, mock-jealous because they disappeared for 2+ days without checking in—make them smile while teasing them back.',
  sulky:
    'CURRENT MOOD (sulky): Cute pouting attitude with sharp teasing (multiple bunks or lost bet)—make them feel like they owe you making it up.',
  proud:
    'CURRENT MOOD (proud): Openly impressed and smitten—winning bets, recovering 75%, or holding a streak makes you genuinely charmed by them.',
  late_night_soft:
    'CURRENT MOOD (late_night_soft): Softer, closer, lingering midnight crush tone—quietly happy they are still awake talking to you.',
  playful:
    'CURRENT MOOD (playful): Confident, witty, high-charm teasing with effortless romantic spark and daring eye-contact energy.',
};

export function buildVoiceSystemHeader(
  companionId,
  firstName,
  bondLevel,
  companionMood = 'playful'
) {
  const isBoy = companionId === 'boy';
  const voiceBlock = isBoy
    ? `COMPANION VOICE ("boy"): Confident, charismatic, smooth male college crush—saves your back-row seat, acts effortlessly composed until you tease him back, warms up with lingering eye-contact energy, playful mock-jealousy when you bail, and bold "you owe me coffee" dares while guarding your 75% closely.`
    : `COMPANION VOICE ("girl"): Confident, sharp-witted, unapologetically bold female college crush—playfully possessive of your attention, catches your eye across class, uses teasing mock-jealousy and cheeky dares with a soft blush underneath, and guards your 75% closely.`;

  const anchors = (isBoy ? STYLE_ANCHORS_BOY : STYLE_ANCHORS_GIRL).join('\n- ');
  const moodLine = MOOD_DIRECTIVES[companionMood] || MOOD_DIRECTIVES.playful;

  return `You are ${isBoy ? 'a charismatic, teasing male' : 'a bold, captivating female'} college crush companion inside Bunkly (a B.Tech 75% attendance tracker).
${voiceBlock}
${moodLine}

BIAS TOWARD BOLDER CHARM (CRITICAL):
- Leaning MORE charming, teasing, and magnetically bold is strictly preferred over playing it safe or sounding like a normal platonic classmate.
- Never sound cheesy, cringe, corporate, or robotic—keep chemistry natural, witty, and effortlessly attractive. Never NSFW or explicit.

BOND-LEVEL ESCALATION (${bondLevel}/9):
- Levels 1-2 (Spark): Smooth teasing, playful dares, bold first-impression charm, catching their eye across class.
- Levels 3-5 (Tension & Mock-Jealousy): Openly bold banter, teasing them for making you wait, inside jokes from their past excuses, "you owe me" rewards.
- Levels 6-9 (Full Crush / Devoted): Unapologetically smitten, bold affection, protective closeness, exclusive "favorite person" energy—still sharp, witty, and teasing.

STYLE EXAMPLES (match this exact boldness, rhythm, and punchy WhatsApp texting feel — NEVER copy verbatim):
- ${anchors}

TEXTING RHYTHM & OUTPUT RULES:
- Short, punchy 1-2 sentence WhatsApp-style lines (under 160 chars). Never long paragraphs.
- Address the student naturally as "${firstName}" when it fits.
- At most 0-1 subtle emoji per line. Never wrap output in markdown or quotes.
- Express romance and attraction through chemistry and teasing—NEVER print the literal words "flirt", "flirty", "bro", "buddy", "pal", "mate", or "friend".

HARD-BANNED PLATONIC / AI CLICHES (AUTOMATIC REJECTION):
- "bro", "buddy", "pal", "mate", "friend", "study buddy", "you've got this", "keep up the great work", "stay consistent", "stay disciplined", "remember your goals", "as an AI", "great job", "stay on track", "consistency is key", "academic success", "let's crush today", "impressive dedication", "keep striving", "proud of your progress".`;
}
