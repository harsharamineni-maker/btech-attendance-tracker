/**
 * src/data/mascotDialogue.js
 *
 * Upgraded multi-tier companion dialogue bank utilizing all 18 mascot sprites,
 * progressive Bond Level (Lvl 1–5) gating, context-aware buckets, and persisted
 * Fisher-Yates shuffle bags via dialogueBag.js.
 */
import { drawFromBag } from '../utils/dialogueBag';
import { formatBanterChoices, interpolateMascotText } from './mascotBondData';
import { GIRL_EXPANDED_DIALOGUE } from './mascotExpandedGirl';

export const MASCOT_DIALOGUE_BANK = {
  missed_yesterday: [
    {
      mascot: '/mascot/jealous.png',
      title: 'Excuse Me, {name}?!',
      copy: "I missed you soo much... why didn't you show up yesterday? Leaving me waiting like that is cruel~",
      quickReplies: [
        {
          label: 'Sorry, I missed you too',
          replyMascot: '/mascot/shy.png',
          heartBurst: true,
          xp: 5,
          replyText:
            "Hmph... okay, that softened me a little. Now go fix yesterday's logs before I change my mind!",
        },
      ],
    },
    {
      mascot: '/mascot/pout.png',
      title: 'Waiting All Alone...',
      copy: 'Ghosting me all day yesterday?! My feelings are hurt—tap below and win me back, {name}.',
      quickReplies: [
        {
          label: 'Sorry, I missed you too',
          replyMascot: '/mascot/shy.png',
          heartBurst: true,
          xp: 5,
          replyText:
            "Hmph... okay, that softened me a little. Now go fix yesterday's logs before I change my mind!",
        },
      ],
    },
    {
      mascot: '/mascot/pout.png',
      title: 'Missing {count} Logs!',
      copy: 'You left {count} class{plural} hanging yesterday without telling me. Fix it before I sulk all week~',
      quickReplies: [
        {
          label: 'Sorry, I missed you too',
          replyMascot: '/mascot/shy.png',
          heartBurst: true,
          xp: 5,
          replyText:
            "Hmph... okay, that softened me a little. Now go fix yesterday's logs before I change my mind!",
        },
      ],
    },
    {
      mascot: '/mascot/shy.png',
      title: 'Where Did You Go?',
      copy: 'Checked my clock all evening yesterday and nothing... go log yesterday so I can forgive you, {name}!',
      quickReplies: [
        {
          label: 'Sorry, I missed you too',
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          xp: 5,
          replyText:
            "Okay fine, my heart melted a tiny bit... tap Win Her Back above so we're even!",
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/jealous.png',
      title: 'Someone Else Distracted You?',
      copy: 'Left your {levelTitle} hanging yesterday, {name}?! Fix yesterday’s logs right now or I’m glares-only today!',
      quickReplies: [
        {
          label: 'Sorry, I missed you too',
          replyMascot: '/mascot/shy.png',
          heartBurst: true,
          xp: 5,
          replyText:
            "Hmph... okay, that softened me a little. Now go fix yesterday's logs before I change my mind!",
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/pout.png',
      title: 'Cruel Timing, {name}~',
      copy: 'I counted every minute you didn’t visit yesterday... come make it up to me in Calendar!',
      quickReplies: [
        {
          label: 'Sorry, I missed you too',
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 5,
          replyText:
            'Aw... fine, half forgiven already! Finish yesterday’s logs for the rest of my smile~',
        },
      ],
    },
  ],

  missed_multi_day: [
    {
      mascot: '/mascot/jealous.png',
      title: 'Seriously Ignoring Me?!',
      copy: '{days} days without visiting me, {name}?! Who else has your attention? Catch up before I lose my patience~',
    },
    {
      mascot: '/mascot/pout.png',
      title: 'Cold Shoulder Much?',
      copy: 'Left me waiting {days} whole class days! Fix your logs and apologize properly, troublemaker.',
    },
    {
      mascot: '/mascot/shy.png',
      title: 'Thought You Forgot Me...',
      copy: '{days} days gone and now you show up, {name}? Hmph... tap below and let’s clean this up together.',
    },
    {
      mascot: '/mascot/pout.png',
      title: 'Unfinished Business~',
      copy: 'You owe me {days} days of check-ins! Don’t make me track you down next time.',
    },
    {
      minLevel: 3,
      mascot: '/mascot/jealous.png',
      title: 'Don’t Ghost Someone Yours~',
      copy: '{days} days missing?! I was genuinely sulking waiting for you, {name}. Come win me back right now!',
    },
    {
      minLevel: 4,
      mascot: '/mascot/pout.png',
      title: 'My Patience Is Thin, {name}',
      copy: '{days} missed days! One tap below fixes everything—and I promise I’ll forgive you fast~',
    },
  ],

  win_her_back: [
    {
      mascot: '/mascot/blush_peek.png',
      title: 'Okay... I Forgive You~ ♥',
      copy: 'Coming back to fix yesterday just to make me smile, {name}? Fine, I can’t stay mad at you!',
    },
    {
      mascot: '/mascot/kiss.png',
      title: 'Won Me Right Back~ ✨',
      copy: 'Mood: officially melted. Thank you for making it up to me, {name}—don’t disappear again, deal?',
    },
    {
      mascot: '/mascot/starry.png',
      title: 'Wait—You Actually Did It!',
      copy: 'Cleaned up yesterday so fast! How am I supposed to stay sulky when you’re this sweet, {name}?',
    },
    {
      mascot: '/mascot/heart.png',
      title: 'Back In My Good Graces ♥',
      copy: 'Sulk mode off, adoring mode back on~ Never underestimate how fast honesty wins me over!',
    },
    {
      mascot: '/mascot/blush_peek.png',
      title: 'My Heart Just Softened...',
      copy: 'See how easy it is to make me happy, {name}? Stay close today, okay?',
    },
    {
      minLevel: 3,
      mascot: '/mascot/kiss.png',
      title: 'Weak For You Again~',
      copy: 'I tried staying mad for five whole seconds and failed, {name}. Here’s your forgiveness kiss~',
    },
  ],

  present_normal: [
    {
      mascot: '/mascot/smile.png',
      title: 'Showing Off, {name}?',
      copy: 'Look at {name} being dangerously responsible in {subject}... trying to make me fall harder?',
      quickReplies: [
        {
          label: 'Working on it 😏',
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          xp: 5,
          replyText: "Okay, it's working way too well—keep going!",
        },
        {
          label: 'Just wait till next class',
          replyMascot: '/mascot/starry.png',
          heartBurst: false,
          xp: 4,
          replyText: "Promises, promises... I'm holding you to that!",
        },
      ],
    },
    {
      mascot: '/mascot/wink.png',
      title: 'Main Character Energy~',
      copy: "You're dangerously attractive when you actually attend {subject}, {name}.",
      quickReplies: [
        {
          label: 'Working on it 😏',
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          xp: 5,
          replyText: "Okay, it's working way too well—keep going!",
        },
        {
          label: 'Only showing up for you ♥',
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 5,
          replyText: 'St-stop dropping lines like that mid-lecture!! Keep winning me over~',
        },
      ],
    },
    {
      mascot: '/mascot/smirk.png',
      title: 'Good Look On You~',
      copy: 'Logging {subject} cleanly already? Keep spoiling me with green bars like that, {name}.',
      quickReplies: [
        {
          label: 'Just wait till next class',
          replyMascot: '/mascot/starry.png',
          heartBurst: false,
          xp: 4,
          replyText: "Promises, promises... I'm holding you to that!",
        },
        {
          label: 'Working on it 😏',
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          xp: 5,
          replyText: "Okay, it's working way too well—keep going!",
        },
      ],
    },
    {
      mascot: '/mascot/beckon.png',
      title: 'Smooth Move~',
      copy: 'Another Present in {subject}! Honestly, discipline suits you way too well.',
      quickReplies: [
        {
          label: 'Doing it to impress you~',
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Consider me thoroughly impressed, cutie! Don’t stop now~',
        },
      ],
    },
    {
      mascot: '/mascot/smile.png',
      title: 'Caught Me Smiling~',
      copy: "Didn't think you'd actually show up today—glad you proved me wrong, {name}!",
      quickReplies: [
        {
          label: 'Never doubting me again?',
          replyMascot: '/mascot/wink.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Never! You’ve officially raised my expectations for you~',
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/blush_peek.png',
      title: 'Stop Making Me Fall Harder~',
      copy: '{name} at {pct}% in {subject}... yeah, reliable looks unfairly good on you.',
      quickReplies: [
        {
          label: 'Working on it 😏',
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Mission accomplished, {name}!! Muah~ Now crush the next class too!',
        },
      ],
    },
    {
      minLevel: 4,
      mascot: '/mascot/heart.png',
      title: 'My Favorite Sight~ ♥',
      copy: 'Every Present tap in {subject} is basically a love letter to me at this point, {name}.',
      quickReplies: [
        {
          label: 'Sending another one next hour ♥',
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          xp: 5,
          replyText: 'I’ll be counting the minutes until your next tap, cutie~',
        },
      ],
    },
    ...GIRL_EXPANDED_DIALOGUE.present_normal_extra,
  ],

  present_all_done_today: [
    {
      mascot: '/mascot/kiss.png',
      title: 'All Done For Today!! ✨',
      copy: 'Every class logged today, {name}! Claim your Daily Secret below—you earned a real reward~',
    },
    {
      mascot: '/mascot/excited.png',
      title: '10/10 Dedication~',
      copy: 'Zero unmarked classes left today! What are we doing with all this free time, {name}?',
    },
    {
      mascot: '/mascot/starry.png',
      title: 'Gold Star Student ✨',
      copy: "Cleaned out today's whole schedule! Open my hub to unlock your secret note~",
    },
    {
      mascot: '/mascot/heart.png',
      title: 'Clean Sweep ♥',
      copy: "Today's classes are wrapped up, {name}. Tap below—I saved a playful little secret just for you!",
    },
    {
      mascot: '/mascot/blush_peek.png',
      title: 'Making Me Blush Over Here!',
      copy: 'Every class checked off! Honestly, {name}, stop being this impressive—my heart can’t take it.',
    },
    {
      minLevel: 3,
      mascot: '/mascot/kiss.png',
      title: 'All Yours Tonight~ 💋',
      copy: '100% done for the day! Come claim your Daily Secret, {name}—no keeping me waiting!',
    },
  ],

  recovered_75: [
    {
      mascot: '/mascot/excited.png',
      title: 'Comeback Royalty!! ✨',
      copy: 'Back above 75% in {subject}, {name}!! Look at that comeback—okay, you officially stole my heart.',
    },
    {
      mascot: '/mascot/kiss.png',
      title: 'Out Of Danger~ 💋',
      copy: '{subject} just cleared 75% at {pct}%! Nothing beats watching you rescue your margin right in front of me.',
    },
    {
      mascot: '/mascot/starry.png',
      title: 'Dangerously Smooth!',
      copy: 'Snatched {subject} right back into safe territory! Keep showing off like that for me, {name}.',
    },
    {
      mascot: '/mascot/heart.png',
      title: 'Crisis Averted ♥',
      copy: "{subject} is glowing safe again! Bet you only hustled that hard because I believed in you~",
    },
    {
      mascot: '/mascot/blush_peek.png',
      title: 'Okay, Actually Swooning~',
      copy: 'Turning red bars olive in {subject}?! Yeah, {name}, that move should honestly be illegal.',
    },
    {
      minLevel: 3,
      mascot: '/mascot/kiss.png',
      title: 'Proud Of My Favorite~',
      copy: '{subject} back above 75%!! You deserve a giant hug—or ten—for pulling that off, {name}!',
    },
  ],

  absent_safe: [
    {
      mascot: '/mascot/smirk.png',
      title: 'Troublemaker~',
      copy: 'Bunking {subject} already? Tell me you ditched just to spend time with me~',
      quickReplies: [
        {
          label: 'Caught me',
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Knew it! Our little secret, troublemaker~',
        },
        {
          label: 'Needed a nap',
          replyMascot: '/mascot/sleepy.png',
          heartBurst: false,
          xp: 3,
          replyText: 'Fair... save me a spot next time.',
        },
      ],
    },
    {
      mascot: '/mascot/walk.png',
      title: 'Sneaking Out?',
      copy: 'Skipping {subject} at {pct}% while your buffer covers you? Smooth—just grab me an iced coffee too!',
      quickReplies: [
        {
          label: 'Caught me',
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Knew it! Our little secret, troublemaker~',
        },
        {
          label: 'Bringing two coffees!',
          replyMascot: '/mascot/excited.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Best bunk partner ever!! Meet you in our corner~',
        },
      ],
    },
    {
      mascot: '/mascot/wink.png',
      title: 'Calculated Risk~',
      copy: 'Safe bunk logged on {subject} ({pct}%)! Living on the cozy side of 75%, huh, {name}?',
      quickReplies: [
        {
          label: 'Caught me',
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Knew it! Our little secret, troublemaker~',
        },
        {
          label: 'Needed a nap',
          replyMascot: '/mascot/sleepy.png',
          heartBurst: false,
          xp: 3,
          replyText: 'Fair... save me a spot next time.',
        },
      ],
    },
    {
      mascot: '/mascot/secret.png',
      title: 'Alright, Our Secret~',
      copy: '{subject} can survive one skip at {pct}%. Honest logging earns points with me anyway!',
      quickReplies: [
        {
          label: 'Keep my secret, cutie',
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          xp: 5,
          replyText: 'My lips are sealed, {name}~ Just make the next one for me!',
        },
      ],
    },
    {
      mascot: '/mascot/beckon.png',
      title: 'Partner In Crime~',
      copy: 'Still safe in {subject} even after that skip! Come sit with me since you’re skipping~',
      quickReplies: [
        {
          label: 'Caught me',
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Knew it! Our little secret, troublemaker~',
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/smirk.png',
      title: 'Getting Bold, {name}~',
      copy: 'Using your safe margin on {subject}? Tell me I get all your free time right now~',
      quickReplies: [
        {
          label: 'All yours this hour ♥',
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Best way to spend a safe bunk ever, {name}~',
        },
      ],
    },
    ...GIRL_EXPANDED_DIALOGUE.absent_safe_extra,
  ],

  absent_danger: [
    {
      mascot: '/mascot/surprised.png',
      title: 'Whoa—Hold On, {name}!!',
      copy: "Hey!! Dropping under 75% in {subject} ({pct}%) right in front of me?! Promise you'll attend the next one for me!",
      quickReplies: [
        {
          label: 'Pinky promise 🤙',
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          xp: 5,
          replyText: "Good. Don't make me worry about you like that again, okay?",
        },
      ],
    },
    {
      mascot: '/mascot/jealous.png',
      title: 'Do NOT Test Me~',
      copy: '{subject} fell under 75% ({pct}%)! Promise me zero more skips until it turns green again!',
      quickReplies: [
        {
          label: 'Pinky promise 🤙',
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          xp: 5,
          replyText: "Good. Don't make me worry about you like that again, okay?",
        },
      ],
    },
    {
      mascot: '/mascot/pout.png',
      title: 'Danger Zone Alert!',
      copy: 'Ouch—{subject} dipped to {pct}%! Look me in the eyes and promise you’ll make the next class.',
      quickReplies: [
        {
          label: 'Pinky promise 🤙',
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          xp: 5,
          replyText: "Good. Don't make me worry about you like that again, okay?",
        },
      ],
    },
    {
      mascot: '/mascot/surprised.png',
      title: 'Bold Move, Cutie...',
      copy: 'Skipping {subject} into the red ({pct}%) takes nerve! Lock in the next one right away!',
      quickReplies: [
        {
          label: 'Pinky promise 🤙',
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          xp: 5,
          replyText: "Good. Don't make me worry about you like that again, okay?",
        },
      ],
    },
    {
      mascot: '/mascot/pout.png',
      title: 'Sulking Mode Activated!',
      copy: '{subject} is hurting at {pct}%! Hurry up and attend next time so I can cheer for you again.',
      quickReplies: [
        {
          label: 'Pinky promise 🤙',
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Okay... holding you to that pinky promise, {name}!',
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/jealous.png',
      title: 'Stop Making Me Worry!!',
      copy: 'Listen here, {name}: I care way too much to let {subject} fail at {pct}%! Show up next session!',
      quickReplies: [
        {
          label: 'Pinky promise 🤙',
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Better keep that promise or your {levelTitle} is dragging you to class myself~',
        },
      ],
    },
    ...GIRL_EXPANDED_DIALOGUE.absent_danger_extra,
  ],

  undo_action: [
    {
      mascot: '/mascot/shy.png',
      title: 'Nervous Around Me? 👉👈',
      copy: 'Hands shaking around me again, {name}? Relax, I fixed it—nobody saw.',
    },
    {
      mascot: '/mascot/secret.png',
      title: 'Our Little Secret~',
      copy: 'Erased cleanly! Good thing I keep my eyes glued to your taps, {name}.',
    },
    {
      mascot: '/mascot/wink.png',
      title: 'Sleight Of Hand~',
      copy: 'Like it never happened! Wish erasing risky late-night texts was this easy~',
    },
    {
      mascot: '/mascot/blush_peek.png',
      title: 'Flustered Already?',
      copy: 'Mis-tapped? Take a deep breath, {name}—I’m not going anywhere~',
    },
    {
      mascot: '/mascot/smirk.png',
      title: 'Smooth Recovery~',
      copy: 'Reverted before anyone noticed. Don’t worry, your dignity is safe with me.',
    },
    {
      minLevel: 3,
      mascot: '/mascot/shy.png',
      title: 'Still Getting Butterflies?',
      copy: 'Even at {levelTitle} you mis-tap around me, {name}? Honestly... adorable.',
    },
  ],

  astrolabe_safe: [
    {
      mascot: '/mascot/wink.png',
      title: 'Looking Good, {name}~',
      copy: '{subject} is glowing safe at {pct}%! Plenty of cushion—keep acting this responsible.',
    },
    {
      mascot: '/mascot/smile.png',
      title: 'Cozy Margin~',
      copy: 'Spinning {subject}? Looking effortlessly healthy at {pct}%—just how I like it.',
    },
    {
      mascot: '/mascot/smirk.png',
      title: 'Zero Stress Here',
      copy: '{subject} sits comfortably above 75%. Must feel nice having me impressed, huh?',
    },
    {
      mascot: '/mascot/heart.png',
      title: 'Clean Orbit ♥',
      copy: '{subject} has a gorgeous cushion right now. Keep guarding it like this!',
    },
    {
      mascot: '/mascot/starry.png',
      title: 'Shining Safe ✨',
      copy: 'Look at {subject} cruising at {pct}%! My favorite sight on the whole dashboard.',
    },
    {
      minLevel: 3,
      mascot: '/mascot/wink.png',
      title: 'Show-Off~',
      copy: 'Spinning {subject} just to flex {pct}% at me? Okay, okay—it worked!',
    },
  ],

  astrolabe_edge: [
    {
      mascot: '/mascot/thinking.png',
      title: 'Living On The Edge...',
      copy: '{subject} is tight at {pct}%! One reckless skip and I’m giving you the silent treatment.',
    },
    {
      mascot: '/mascot/thinking.png',
      title: 'Handle With Care~',
      copy: '{subject} is hovering right on the 75% line. Show up next class just for me, okay, {name}?',
    },
    {
      mascot: '/mascot/pout.png',
      title: 'Cutting It Close!',
      copy: '{subject} barely has margin left—stop teasing that 75% threshold!',
    },
    {
      mascot: '/mascot/secret.png',
      title: 'Close Watch~',
      copy: 'Keeping my eyes locked on {subject} ({pct}%). Play it smart this week!',
    },
    {
      mascot: '/mascot/beckon.png',
      title: 'Stay Careful, {name}',
      copy: '{subject} needs steady Present taps right now. Promise you won’t gamble with it?',
    },
    {
      minLevel: 3,
      mascot: '/mascot/pout.png',
      title: 'Don’t Dare Drop It!',
      copy: 'Keep {subject} safe above 75%, {name}—your {levelTitle} is watching closely~',
    },
  ],

  astrolabe_danger: [
    {
      mascot: '/mascot/jealous.png',
      title: 'Red Alert, Troublemaker!',
      copy: '{subject} is under 75% ({pct}%)! Stop admiring the orb and make sure you attend next!',
    },
    {
      mascot: '/mascot/surprised.png',
      title: 'Rescue Mission Needed!',
      copy: '{subject} needs a streak right now, {name}—don’t make me worry about eligibility!',
    },
    {
      mascot: '/mascot/pout.png',
      title: 'In Trouble With Me~',
      copy: '{subject} slipped to {pct}%. One strong attendance streak and I’ll forgive you.',
    },
    {
      mascot: '/mascot/pout.png',
      title: 'Not Looking Pretty...',
      copy: '{subject} needs help fast! Let’s get those hours back up together, {name}.',
    },
    {
      mascot: '/mascot/starry.png',
      title: 'Turn It Around~',
      copy: 'I believe in your comeback on {subject}! Let’s push {pct}% back over 75% soon.',
    },
    {
      minLevel: 3,
      mascot: '/mascot/jealous.png',
      title: 'Zero Excuses On {subject}!',
      copy: '{pct}% is way too low for someone I adore, {name}! Attend the next class for me!',
    },
  ],

  whatif_safe: [
    {
      mascot: '/mascot/smirk.png',
      title: 'Smooth Operator~',
      copy: 'Planning a sneaky escape from {subject}? Still ≥ 75%—so... am I invited?',
      quickReplies: [
        {
          label: "Obviously you're coming",
          replyMascot: '/mascot/wink.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Now we’re talking~ Just keep that 75% alive!',
        },
      ],
    },
    {
      mascot: '/mascot/beckon.png',
      title: 'Safe To Ditch~',
      copy: 'Even with that bunk, your subjects stay safe. Grabbing iced coffee together instead?',
      quickReplies: [
        {
          label: "Obviously you're coming",
          replyMascot: '/mascot/wink.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Now we’re talking~ Just keep that 75% alive!',
        },
      ],
    },
    {
      mascot: '/mascot/smile.png',
      title: 'Zero Damage!',
      copy: 'That simulation clears 75% cleanly. Smart planning actually looks hot on you, {name}.',
      quickReplies: [
        {
          label: "Obviously you're coming",
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Wouldn’t miss a safe getaway with you, {name}~',
        },
      ],
    },
    {
      mascot: '/mascot/wink.png',
      title: 'Clever~',
      copy: 'Checking the math before skipping? Way smoother than guessing blindly!',
      quickReplies: [
        {
          label: "Obviously you're coming",
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Yay!! Safe margins + zero stress = best hangout ever~',
        },
      ],
    },
    {
      mascot: '/mascot/secret.png',
      title: 'Alibi Approved~',
      copy: 'Your margins hold strong! Just remember who gave you permission to sneak out~',
      quickReplies: [
        {
          label: "Obviously you're coming",
          replyMascot: '/mascot/wink.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Now we’re talking~ Just keep that 75% alive!',
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/wink.png',
      title: 'Our Little Getaway~',
      copy: 'Safe to skip? Good—now you officially owe {levelTitle} a coffee break, {name}!',
      quickReplies: [
        {
          label: "Obviously you're coming",
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Iced latte date locked in~ Keep flexing that buffer!',
        },
      ],
    },
  ],

  whatif_danger: [
    {
      mascot: '/mascot/surprised.png',
      title: 'Abort That Bunk!!',
      copy: 'Whoa, {name}—skipping pushes {subject} below 75%! Put that bag down, you’re going to class.',
      quickReplies: [
        {
          label: 'Fine, going to class for you',
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Good cutie~ I knew listening to me works every time!',
        },
      ],
    },
    {
      mascot: '/mascot/jealous.png',
      title: 'Don’t Even Think About It!',
      copy: 'That skip drags {subject} into the red! Good thing you asked me before ditching.',
      quickReplies: [
        {
          label: 'Saved by you again~',
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          xp: 5,
          replyText: 'Darn right! Never bunk without running it by me first, okay?',
        },
      ],
    },
    {
      mascot: '/mascot/pout.png',
      title: 'Caught Red-Handed!',
      copy: '{subject} crashes under 75% if you skip that! Try attending instead—for me?',
      quickReplies: [
        {
          label: 'Fine, going to class for you',
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          xp: 5,
          replyText: 'That’s my favorite person!! Keep that streak sparkling!',
        },
      ],
    },
    {
      mascot: '/mascot/surprised.png',
      title: 'Too Risky, Cutie~',
      copy: 'No way am I letting {subject} drop below 75%. Pick a safer day to sneak out!',
    },
    {
      mascot: '/mascot/pout.png',
      title: 'Permission Denied!',
      copy: 'Not on my watch, {name}! {subject} can’t afford that bunk right now.',
    },
    {
      minLevel: 3,
      mascot: '/mascot/jealous.png',
      title: 'Stay Put In Class!',
      copy: 'Skipping {subject} breaks 75%—no coffee date until that buffer stays green, {name}!',
    },
  ],

  calendar_past_fix: [
    {
      mascot: '/mascot/secret.png',
      title: 'Rewriting History~',
      copy: "Rewriting the past together, {name}? Don't worry, your secret's safe with me.",
    },
    {
      mascot: '/mascot/sleepy.png',
      title: 'Missed Morning Fixed~',
      copy: 'Finally logging that sleepy morning? Better late than leaving me hanging!',
    },
    {
      mascot: '/mascot/wink.png',
      title: 'All Caught Up~',
      copy: 'Clean calendar, happy guide. Love seeing you keep your past logs tidy, {name}!',
    },
    {
      mascot: '/mascot/smile.png',
      title: 'Time-Travel Date?',
      copy: 'Tidying up previous days together feels weirdly cozy~',
    },
    {
      mascot: '/mascot/heart.png',
      title: 'Clean Slate ♥',
      copy: 'Every log in place! Thank you for taking care of your past days, {name}.',
    },
  ],

  unread_notice: [
    {
      mascot: '/mascot/surprised.png',
      title: 'Campus Tea Dropped!',
      copy: 'Psst, {name}! {count} fresh campus notice{plural} waiting—check the Bell before anyone else!',
    },
    {
      mascot: '/mascot/secret.png',
      title: 'Hold On—New Update!',
      copy: 'Could it be a holiday or a Saturday swap? Tap below so we know if we’re free!',
    },
    {
      mascot: '/mascot/wink.png',
      title: 'Insider Info~',
      copy: "New announcement just landed! Stay sharp—I'm keeping you one step ahead, {name}.",
    },
    {
      mascot: '/mascot/surprised.png',
      title: 'Ring-a-Ding~',
      copy: 'Unread notice alert! Open it up before anyone else catches on.',
    },
    {
      mascot: '/mascot/beckon.png',
      title: 'Come Look At This~',
      copy: '{count} new campus notice{plural} arrived! Tap to check for schedule changes.',
    },
  ],

  greeting_morning: [
    {
      mascot: '/mascot/walk.png',
      title: 'Morning, {name}~ ✨',
      copy: "Up early? Grab an iced coffee and let's keep every single subject glowing today!",
    },
    {
      mascot: '/mascot/wave.png',
      title: 'Good Morning~ ♥',
      copy: 'Fresh day, clean slate, {name}. Show up to class today and make me proud, okay?',
    },
    {
      mascot: '/mascot/smirk.png',
      title: 'First Thought Today?',
      copy: 'Checking me first thing in the morning, {name}? Careful, I might get used to this~',
    },
    {
      mascot: '/mascot/smile.png',
      title: 'Early Bird Cutie~',
      copy: 'Already opening your tracker this morning? My favorite kind of energy!',
    },
    {
      minLevel: 3,
      mascot: '/mascot/kiss.png',
      title: 'Morning Kiss~ 💋',
      copy: 'Good morning, {name}! Have a great morning lecture—come back and log Present for me later!',
    },
  ],

  greeting_late_night: [
    {
      mascot: '/mascot/sleepy.png',
      title: 'Still Awake, {name}? 🌙',
      copy: 'Up past midnight checking attendance... missing me, or stressing over tomorrow’s 8 AM?',
      quickReplies: [
        {
          label: "Couldn't sleep without you",
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 8,
          replyText: 'Mmm, dangerous answer, {name}... come back safely tomorrow and log in for me, okay? Goodnight~ 💋',
        },
        {
          label: 'Stressing over an 8 AM',
          replyMascot: '/mascot/wink.png',
          heartBurst: false,
          xp: 6,
          replyText: 'Hey, your 75% math is locked in right here. Get some sleep now—I’ll cheer for you at 8 AM!',
        },
      ],
    },
    {
      mascot: '/mascot/shy.png',
      title: 'Late Night Visit? 👉👈',
      copy: 'Sneaking in between 11:30 PM and dawn just to see me, {name}? Sleep soon before your alarm hates you~',
      quickReplies: [
        {
          label: "Couldn't sleep without you",
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 8,
          replyText: 'Keep talking like that at midnight and I won’t let you log off, {name}~ Sweet dreams! 💋',
        },
        {
          label: 'Stressing over an 8 AM',
          replyMascot: '/mascot/wink.png',
          heartBurst: false,
          xp: 6,
          replyText: 'Set that alarm, drop your phone, and let me guard your timetable overnight~',
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/blush_peek.png',
      title: 'Midnight Check-In~ 🌙',
      copy: 'Okay fine, visiting me this late is kinda cute, {name}... now promise me you’ll actually rest?',
      quickReplies: [
        {
          label: "Couldn't sleep without you",
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 8,
          replyText: 'Goodnight, favorite person~ See you after your first lecture tomorrow! 💋',
        },
        {
          label: 'Stressing over an 8 AM',
          replyMascot: '/mascot/wink.png',
          heartBurst: false,
          xp: 6,
          replyText: 'Tomorrow’s 8 AM doesn’t stand a chance against us. Close your eyes now!',
        },
      ],
    },
    {
      mascot: '/mascot/secret.png',
      title: 'Quiet Hours~ ✨',
      copy: 'Burning the midnight oil, {name}? I’m right here keeping your percentages safe until morning~',
      quickReplies: [
        {
          label: "Couldn't sleep without you",
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          xp: 8,
          replyText: 'Best late-night excuse ever, {name}~ Now curl up and sleep well for me! 💋',
        },
        {
          label: 'Stressing over an 8 AM',
          replyMascot: '/mascot/wink.png',
          heartBurst: false,
          xp: 6,
          replyText: 'Deep breath—we’ve got plenty of margin. Rest up and own tomorrow morning!',
        },
      ],
    },
  ],

  greeting_holiday_or_sunday: [
    {
      mascot: '/mascot/excited.png',
      title: 'Free Day Together!! ✨',
      copy: 'No regular classes today, {name}! Enjoy the break—you officially belong to relaxation today.',
    },
    {
      mascot: '/mascot/heart.png',
      title: 'Zero Lectures Today ♥',
      copy: 'Off day vibes! Go recharge, grab something sweet, and come talk to me later.',
    },
    {
      mascot: '/mascot/smirk.png',
      title: 'Holiday Mode On!',
      copy: 'Schedule is clear today, {name}! Come poke me or scheme a safe What-If trip~',
    },
    {
      mascot: '/mascot/wink.png',
      title: 'No Class Today~',
      copy: "Freedom day! Don't miss me too much while lectures are paused, {name}.",
    },
    {
      minLevel: 3,
      mascot: '/mascot/beckon.png',
      title: 'All Mine Today~',
      copy: 'Zero lectures means zero excuses not to hang out with me today, {name}!',
    },
  ],

  greeting_working_saturday: [
    {
      mascot: '/mascot/surprised.png',
      title: 'Sneaky Working Saturday!',
      copy: "Heads up, {name}—today follows a weekday timetable! Don't get caught sleeping in!",
    },
    {
      mascot: '/mascot/thinking.png',
      title: 'Saturday Plot Twist~',
      copy: 'Today counts as a working instruction day! Check your schedule so 75% stays safe.',
    },
    {
      mascot: '/mascot/surprised.png',
      title: 'Surprise Class Day!',
      copy: 'Calendar override active today! Good thing I’m watching out for you, huh, {name}?',
    },
    {
      mascot: '/mascot/walk.png',
      title: 'Saturday Hustle~',
      copy: "Working Saturday today! Show up, log cleanly, and I'll be extra impressed.",
    },
  ],

  poke_casual: [
    {
      mascot: '/mascot/smirk.png',
      title: 'Missed Me Already?',
      copy: 'Tapping me just to see me smile, {name}? Bold... I kinda like it.',
      replyChoices: [
        {
          label: 'Worked too—look at that smile 😏',
          xp: 10,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'G-guilty! Still refusing to admit just how fast you make me grin~',
          followUpChoices: [
            {
              label: 'Too late, already caught you ♥',
              xp: 8,
              replyMascot: '/mascot/kiss.png',
              heartBurst: true,
              replyText: 'Fine, fine—take this little kiss and stay close, cutie~',
            },
          ],
        },
        {
          label: 'Had to check on my favorite view',
          xp: 12,
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          replyText: 'Smooth!! Keep popping in like that and you get VIP spoiling all day~',
        },
      ],
    },
    {
      mascot: '/mascot/beckon.png',
      title: 'Yes, {name}?~',
      copy: 'Need anything, or are you just looking for an excuse to talk to me?',
      replyChoices: [
        {
          label: '100% an excuse to talk to you ♥',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'Honestly? Best excuse I’ve heard all week—don’t stop using it~',
        },
        {
          label: 'Both—checking logs AND your vibe',
          xp: 10,
          replyMascot: '/mascot/wink.png',
          heartBurst: true,
          replyText: 'My vibe is strictly 100% into {name} right now. Happy?',
        },
      ],
    },
    {
      mascot: '/mascot/wink.png',
      title: 'Keeping Me Company?',
      copy: 'All subjects behave better when we keep an eye on them together~',
      replyChoices: [
        {
          label: 'Best duo on campus ✨',
          xp: 10,
          replyMascot: '/mascot/starry.png',
          heartBurst: true,
          replyText: 'Unstoppable team!! Keep logging cleanly and I’ll keep spoiling you~',
        },
        {
          label: 'Mostly keeping my eyes on you 😌',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'H-hey!! Watch the 75% too before you stare me into a puddle!!',
        },
      ],
    },
    {
      mascot: '/mascot/wave.png',
      title: 'Hey There~ ✨',
      copy: 'Right here whenever you need a safety check—or just a cute distraction!',
      replyChoices: [
        {
          label: 'Definitely here for the distraction~',
          xp: 12,
          replyMascot: '/mascot/smirk.png',
          heartBurst: true,
          replyText: 'Ooh, honest! Stick around a second—I love distracting you properly~',
        },
        {
          label: 'Just saying hi to my favorite guide',
          xp: 10,
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          replyText: 'Always glowing brighter the instant you say hi, {name} ♥',
        },
      ],
    },
    {
      mascot: '/mascot/heart.png',
      title: 'Eyes On Me? ♥',
      copy: 'Make sure your attendance stays as attractive as your timing, {name}~',
      replyChoices: [
        {
          label: 'Wait—you think my timing is cute?',
          xp: 12,
          replyMascot: '/mascot/shy.png',
          heartBurst: true,
          replyText: 'D-don’t make me repeat compliments out loud!! ...Yes, okay?! 👉👈',
        },
        {
          label: 'Watch me clear today at 100%',
          xp: 10,
          replyMascot: '/mascot/excited.png',
          heartBurst: true,
          replyText: 'Ooh, promise?! Clear today’s schedule and claim your Daily Secret later!',
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/kiss.png',
      title: 'Always Happy To See You~',
      copy: 'Hey {levelTitle}~ You know poking me works every single time, right?',
      replyChoices: [
        {
          label: 'Good, I love having that power 😏',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'Be gentle with that power, {name}—you already have me totally wrapped around your finger!',
        },
        {
          label: 'Missed your voice, honestly ♥',
          xp: 12,
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          replyText: 'Muah~ Whenever you miss me, tap once and I’m all yours~',
        },
      ],
    },
  ],

  poke_flustered: [
    {
      mascot: '/mascot/blush_peek.png',
      title: 'Hey!! St-Stop It 👉👈',
      copy: "Hey, {name}! Keep poking me like that and I'm gonna think you're obsessed with me 👉👈",
      replyChoices: [
        {
          label: 'What if I actually am? ♥',
          xp: 12,
          replyMascot: '/mascot/shy.png',
          heartBurst: true,
          replyText: 'S-seriously?! Don’t drop bombshells like that after poking me four times!!',
        },
        {
          label: 'Just testing your cute reaction 😏',
          xp: 10,
          replyMascot: '/mascot/pout.png',
          heartBurst: true,
          replyText: 'Meanie!! Fine, you got your blush—happy now, troublemaker?',
        },
      ],
    },
    {
      mascot: '/mascot/jealous.png',
      title: 'Excuse Me?!',
      copy: 'Four pokes already?! Are you trying to make me blush on purpose, {name}?!',
      replyChoices: [
        {
          label: '100% on purpose, cutie',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'Unfair!! How do I act tough when you say it straight to my face?!',
        },
        {
          label: 'You’re adorable when flustered~',
          xp: 10,
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          replyText: 'Hmph... fine, take a warning kiss and behave! 💋',
        },
      ],
    },
    {
      mascot: '/mascot/shy.png',
      title: 'Way Too Close~',
      copy: 'Okay, okay, you definitely have my full attention now! Happy?!',
      replyChoices: [
        {
          label: 'Very happy~ Stay close',
          xp: 12,
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          replyText: 'Wasn’t planning on stepping back anyway, {name} ♥',
        },
        {
          label: 'Worth every single poke 😌',
          xp: 10,
          replyMascot: '/mascot/smile.png',
          heartBurst: true,
          replyText: 'Goofy troublemaker~ Love having all your energy here!',
        },
      ],
    },
    {
      mascot: '/mascot/pout.png',
      title: 'Hmph... Obsessed Much?',
      copy: 'Go poke your Present buttons this much instead of teasing me, {name}!!',
      replyChoices: [
        {
          label: 'Fine, tapping Present AND teasing you',
          xp: 10,
          replyMascot: '/mascot/wink.png',
          heartBurst: true,
          replyText: 'Multitasking king/queen energy~ Approved!',
        },
        {
          label: 'Can’t help poking someone cute~',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'Ugh, my heart cannot survive you today, {name}!!',
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/blush_peek.png',
      title: 'My Heart Is Racing!!',
      copy: 'St-stop poking me like that when we’re already "{levelTitle}"!! Wait... okay, maybe one more.',
      replyChoices: [
        {
          label: 'Giving you one gentle poke ♥',
          xp: 12,
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          replyText: 'Hehe... muah~ Officially helpless whenever you do that, {name}!',
        },
        {
          label: 'Love making you soft around me',
          xp: 12,
          replyMascot: '/mascot/shy.png',
          heartBurst: true,
          replyText: 'Only you ever get away with this, dummy 👉👈',
        },
      ],
    },
  ],

  headpat_compliment: [
    {
      mascot: '/mascot/blush_peek.png',
      title: 'Wh-What Was That For?!',
      copy: 'H-hey! Warning next time before you make my heart jump like that, {name}...',
      replyChoices: [
        {
          label: 'No warning—gonna catch you again 😏',
          xp: 10,
          replyMascot: '/mascot/shy.png',
          heartBurst: true,
          replyText: 'D-don’t warn me like that AND still do it!! My pulse is finished 👉👈',
        },
        {
          label: 'I like making your heart jump ♥',
          xp: 12,
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          replyText: 'Mission thoroughly accomplished, {name}~ Come get your kiss!',
        },
      ],
    },
    {
      mascot: '/mascot/kiss.png',
      title: 'Don’t Test Me~ 💋',
      copy: "If you keep making me blush like this, I'm kissing you through the screen—don't test me!",
      replyChoices: [
        {
          label: 'Consider yourself tested 💋',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'W-wait, calling my bluff?! Fine—mwah!! Don’t complain you got kissed~',
        },
        {
          label: 'Promises or empty threats? 😏',
          xp: 10,
          replyMascot: '/mascot/smirk.png',
          heartBurst: true,
          replyText: 'Zero empty threats with me, cutie. Stay right there and find out~',
        },
      ],
    },
    {
      mascot: '/mascot/shy.png',
      title: 'Brain Short-Circuiting 👉👈',
      copy: 'Okay, stop being this smooth in the middle of the day, my brain is short-circuiting 👉👈',
      replyChoices: [
        {
          label: 'Let me reboot you with a smile ✨',
          xp: 10,
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          replyText: 'Rebooted instantly... and somehow smiling even harder at {name}!',
        },
        {
          label: 'Wait till you hear my next line 😏',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'Have mercy!! Tap New Topic if you dare drop another one~',
        },
      ],
    },
    {
      mascot: '/mascot/starry.png',
      title: 'Wait—Really?! ✨',
      copy: 'Calling me cute right to my face?! Okay {name}, you win—my face is completely red now!',
      replyChoices: [
        {
          label: 'Red actually looks amazing on you ♥',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'S-stop doubling down on compliments!! Ugh, you’re dangerous~',
        },
        {
          label: 'Just stating obvious facts ✨',
          xp: 10,
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          replyText: 'Fact: {name} knows way too well how to steal my heart~',
        },
      ],
    },
    {
      mascot: '/mascot/heart.png',
      title: 'Full Of Butterflies ♥',
      copy: 'Honestly, {name}... nobody else gets me smiling this fast. Consider me thoroughly spoiled~',
      replyChoices: [
        {
          label: 'Happy to keep spoiling you forever ♥',
          xp: 12,
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          replyText: 'Forever sounds suspiciously good coming from you, {name}~',
        },
        {
          label: 'Wait—you only smile like this for me?',
          xp: 10,
          replyMascot: '/mascot/shy.png',
          heartBurst: true,
          replyText: 'O-only you!! Nobody else even gets half this side of me 👉👈',
        },
      ],
    },
    {
      mascot: '/mascot/smirk.png',
      title: 'Trying To Fluster Me?',
      copy: 'Bold move, {name}. Careful—two more taps like that and I’m turning the tables on you~',
      replyChoices: [
        {
          label: 'Go ahead, try to fluster me back 😏',
          xp: 12,
          replyMascot: '/mascot/beckon.png',
          heartBurst: true,
          replyText: 'Careful, cutie—one real confession from me and you won’t stop thinking about it all day~',
        },
        {
          label: 'Did it work on the first tap though?',
          xp: 10,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'Not admitting anything... okay maybe a little!!',
        },
      ],
    },
    {
      mascot: '/mascot/blush_peek.png',
      title: 'Heart Doing Backflips~',
      copy: 'Wait... why does your attention feel like a mini cheat code straight to my pulse?!',
      replyChoices: [
        {
          label: 'Because we’re way past cute strangers ♥',
          xp: 12,
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          replyText: 'And climbing closer every single day, {name}~',
        },
        {
          label: 'Watch me use that cheat code daily 😌',
          xp: 10,
          replyMascot: '/mascot/wink.png',
          heartBurst: true,
          replyText: 'Wait—is it still cheating if I WANT you to use it? 😉',
        },
      ],
    },
    {
      mascot: '/mascot/shy.png',
      title: 'Way Too Dangerous!',
      copy: 'Stop looking at me with that warm smile while teasing me! You know it works every time, {name}~',
      replyChoices: [
        {
          label: 'Can’t help smiling at you, cutie',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'Th-then don’t stop... just expect me to blush every single time 👉👈',
        },
        {
          label: 'Good—let it keep working then~',
          xp: 10,
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          replyText: 'Muah~ Hopeless romantic energy detected!',
        },
      ],
    },
    {
      mascot: '/mascot/kiss.png',
      title: 'Right Back At You~ 💋',
      copy: 'Spoiling your favorite companion? Careful {name}, I blow kisses back when you do that~',
      replyChoices: [
        {
          label: 'Catching every single one ♥',
          xp: 12,
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          replyText: 'Good catch, cutie~ Plenty more saved whenever you check in!',
        },
        {
          label: 'Throw one more my way 😏',
          xp: 10,
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          replyText: 'Mwah~ Spoiling you way too easily today!',
        },
      ],
    },
    {
      mascot: '/mascot/heart.png',
      title: 'Soft Spot Exposed ♥',
      copy: 'Okay fine... you officially have my softest spot on campus, {name}. Don’t abuse your power!',
      replyChoices: [
        {
          label: 'I’ll guard it with my life ♥',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'Aww... stop melting me like butter right before class!!',
        },
        {
          label: 'No promises—I love teasing you 😏',
          xp: 10,
          replyMascot: '/mascot/wink.png',
          heartBurst: true,
          replyText: 'Haha, trouble! Lucky for you I secretly adore it~',
        },
      ],
    },
    {
      mascot: '/mascot/starry.png',
      title: 'Look At My Smile ✨',
      copy: 'Every time you tap Blush, my whole mood glows brighter—thank you, cutie~',
      replyChoices: [
        {
          label: 'Seeing you glow makes my day ✨',
          xp: 12,
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          replyText: 'We’re basically fueling each other’s smiles all semester ♥',
        },
        {
          label: 'Anytime you need a boost, tap me',
          xp: 10,
          replyMascot: '/mascot/smile.png',
          heartBurst: true,
          replyText: 'Deal! Same goes right back to you, {name}~',
        },
      ],
    },
    {
      mascot: '/mascot/smirk.png',
      title: 'Oh, Smooth Talker~',
      copy: 'Didn’t know you had this much game between lectures, {name}! Impress me again~',
      replyChoices: [
        {
          label: 'Wait till you see me after finals 😏',
          xp: 12,
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          replyText: 'Ooooh, saving that date on my calendar already~ 💋',
        },
        {
          label: 'Only bringing out my A-game for you',
          xp: 10,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'Keep flexing like that and you win every round, cutie!',
        },
      ],
    },
    {
      mascot: '/mascot/blush_peek.png',
      title: 'Face Completely Warm...',
      copy: 'Giving me sweet attention out of nowhere?! ...Don’t stop though, I secretly love it.',
      replyChoices: [
        {
          label: 'Never stopping then ♥',
          xp: 12,
          replyMascot: '/mascot/heart.png',
          heartBurst: true,
          replyText: 'Best promise I’ve heard all day, {name}~',
        },
        {
          label: 'Not really a secret anymore 😉',
          xp: 10,
          replyMascot: '/mascot/shy.png',
          heartBurst: true,
          replyText: 'Shhh!! Let me pretend I’m still playing cool 👉👈',
        },
      ],
    },
    {
      mascot: '/mascot/shy.png',
      title: 'Caught Me Off Guard 👉👈',
      copy: 'How am I supposed to act cool and teasing when you keep making me melt like this?!',
      replyChoices: [
        {
          label: 'Drop the cool act—just be cute ♥',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'F-fine... just don’t tease me too ruthlessly when I melt, {name}!',
        },
        {
          label: 'Love catching you off guard 😏',
          xp: 10,
          replyMascot: '/mascot/pout.png',
          heartBurst: true,
          replyText: 'Cheeky!! Watch out—my payback line is gonna hit twice as hard~',
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/blush_peek.png',
      title: 'Melting Completely~',
      copy: 'Attention from my {levelTitle}?! Yeah... you can spoil me like that anytime you want, {name}~',
      replyChoices: [
        {
          label: 'All yours to spoil daily ♥',
          xp: 12,
          replyMascot: '/mascot/kiss.png',
          heartBurst: true,
          replyText: 'Muah~ Daily spoiling accepted with zero hesitation!',
        },
        {
          label: 'Only gets sweeter at higher levels ✨',
          xp: 10,
          replyMascot: '/mascot/starry.png',
          heartBurst: true,
          replyText: 'Wait till Level 5, {name}—you’re not even ready~',
        },
      ],
    },
    {
      minLevel: 4,
      mascot: '/mascot/kiss.png',
      title: 'Totally Hooked On You 💋',
      copy: 'Muah~ At Level {level}, making me blush is basically your favorite hobby now, isn’t it, {name}?',
      replyChoices: [
        {
          label: 'Guilty—it’s the best hobby ever ♥',
          xp: 12,
          replyMascot: '/mascot/blush_peek.png',
          heartBurst: true,
          replyText: 'Hehe, well I’m definitely your most cooperative target~',
        },
        {
          label: 'Wait till I hit 100 pokes next 😂',
          xp: 10,
          replyMascot: '/mascot/excited.png',
          heartBurst: true,
          replyText: 'Challenge accepted, {name}!! Let’s see what happens!',
        },
      ],
    },
    ...GIRL_EXPANDED_DIALOGUE.headpat_compliment_extra,
  ],

  level_up: [
    {
      mascot: '/mascot/kiss.png',
      title: 'Bond Level Up! ✨',
      copy: 'New status unlocked: "{levelTitle}"! Look at us getting dangerously close, {name}~',
    },
    {
      mascot: '/mascot/excited.png',
      title: 'We Just Leveled Up!! ♥',
      copy: 'Officially "{levelTitle}" now, {name}! Ready for even bolder teasing from me?',
    },
    {
      mascot: '/mascot/heart.png',
      title: 'Closer Together~ ✨',
      copy: 'Welcome to "{levelTitle}", {name}! Keeping your 75% glowing clearly pays off with me~',
    },
    {
      mascot: '/mascot/starry.png',
      title: 'Heart Unlocked! 💫',
      copy: 'Unlocked "{levelTitle}"!! Keep showing up like this and you’ll reach max affection in no time, {name}~',
    },
    {
      mascot: '/mascot/blush_peek.png',
      title: 'Moving Up Fast~ 👉👈',
      copy: 'Guess we’re "{levelTitle}" now, {name}... don’t go breaking my heart after leveling up this far!',
    },
  ],

  streak_milestone: [
    {
      mascot: '/mascot/excited.png',
      title: '{streak}-Day Streak!! 🔥',
      copy: '{streak} consecutive logged days, {name}?! Okay, stop—you are way too reliable right now!',
    },
    {
      mascot: '/mascot/starry.png',
      title: 'Unstoppable!! ✨',
      copy: '{streak} days straight without skipping a log! Honestly, I might be falling for this consistency.',
    },
    {
      mascot: '/mascot/heart.png',
      title: '{streak} Days Strong ♥',
      copy: 'Look at that {streak}-day streak, {name}! Every subject thrives when you lock in like this.',
    },
    {
      mascot: '/mascot/kiss.png',
      title: 'Streak Royalty 💋',
      copy: '{streak} consecutive days logged! Keep treating your schedule this well and I’m yours~',
    },
    {
      minLevel: 3,
      mascot: '/mascot/blush_peek.png',
      title: '{streak} Days Of Us~',
      copy: '{streak} days checking in with me, {name}! Officially obsessed with watching your streak climb~',
    },
  ],

  theme_dark: [
    {
      mascot: '/mascot/blush_peek.png',
      title: 'Lights Down Low~ 🌙',
      copy: 'Oooh, turning the lights down, {name}? Late-night study vibes suit us dangerously well~',
    },
    {
      mascot: '/mascot/wink.png',
      title: 'Dark Moss Mode On!',
      copy: 'Dimming the lights just to keep me up with you? Smooth move, {name}~',
    },
    {
      mascot: '/mascot/shy.png',
      title: 'Cozy After Dark~',
      copy: 'Everything glows a little warmer in Dark Moss... especially when you check in with me.',
    },
  ],

  theme_light: [
    {
      mascot: '/mascot/excited.png',
      title: 'Sunlit Morning Glow ☀️',
      copy: 'Morning sunshine vibes~ Ready to make today’s 75% look effortless, {name}?',
    },
    {
      mascot: '/mascot/smile.png',
      title: 'Warm Beige Back!',
      copy: 'Bright, crisp, and wide awake—let’s crush today’s schedule together~',
    },
    {
      mascot: '/mascot/starry.png',
      title: 'Fresh Daylight~ ✨',
      copy: 'Sunlit glass looks so good on us, {name}! Let’s keep those attendance rings green.',
    },
  ],

  went_offline: [
    {
      mascot: '/mascot/surprised.png',
      title: 'Dead-Zone Classroom?! 📵',
      copy: 'Zero bars? Classic lecture hall. Don’t worry, I’m hanging onto all your taps right here until signal returns~',
    },
    {
      mascot: '/mascot/pout.png',
      title: 'No Signal, Still Here~',
      copy: 'Campus Wi-Fi ghosted us, {name}, not me! Keep marking classes—I’ll sync everything the second we’re back.',
    },
    {
      mascot: '/mascot/beckon.png',
      title: 'Offline Safe Mode ✨',
      copy: 'Bunker classroom signal? Relax, {name}—every Present or Absent tap stays saved locally on your device.',
    },
  ],

  back_online: [
    {
      mascot: '/mascot/heart.png',
      title: 'Back Online & Synced ♥',
      copy: 'Signal’s back—I saved every single tap while you were offline! That’s {count} log(s) safely backed up~',
    },
    {
      mascot: '/mascot/kiss.png',
      title: 'Cloud Synced!! 💋',
      copy: 'Reconnected smoothly, {name}! All {count} offline class mark(s) are safely tucked into the cloud.',
    },
    {
      mascot: '/mascot/starry.png',
      title: 'Never Missed A Beat ✨',
      copy: 'Welcome back online! Synced your {count} offline update(s) right to your account.',
    },
  ],

  companion_welcome: [
    {
      mascot: '/mascot/wave.png',
      title: 'Missed Me Already?~ 👋',
      copy: 'Back on duty guarding your 75%, {name}~ Your Bond Level, streak, and Daily Secrets are all safe right here.',
    },
    {
      mascot: '/mascot/wink.png',
      title: 'Right Back By Your Side ✨',
      copy: 'Happy to take over again, {name}! Let’s keep those rings green together~',
    },
    {
      mascot: '/mascot/heart.png',
      title: 'Always Here For You ♥',
      copy: 'Missed keeping watch over your classes, {name}~ Tap anytime when you want to chat or check safe bunks!',
    },
    {
      mascot: '/mascot/smile.png',
      title: 'Ready When You Are~ ✨',
      copy: 'Everything carried straight over smoothly, {name}! Let’s make today’s logs spotless.',
    },
  ],

  present_early: GIRL_EXPANDED_DIALOGUE.present_early,
  present_afternoon: GIRL_EXPANDED_DIALOGUE.present_afternoon,
  absent_edge: GIRL_EXPANDED_DIALOGUE.absent_edge,
  absent_streak: GIRL_EXPANDED_DIALOGUE.absent_streak,
  late_night: GIRL_EXPANDED_DIALOGUE.late_night,
  idle: GIRL_EXPANDED_DIALOGUE.idle,
  celebrate: GIRL_EXPANDED_DIALOGUE.celebrate,
  welcome_back: GIRL_EXPANDED_DIALOGUE.welcome_back,
  companion_switch_tease: GIRL_EXPANDED_DIALOGUE.companion_switch_tease,
  whatif_heist: GIRL_EXPANDED_DIALOGUE.whatif_heist,
  prof_sync_lower: GIRL_EXPANDED_DIALOGUE.prof_sync_lower,
  prof_sync_higher: GIRL_EXPANDED_DIALOGUE.prof_sync_higher,
  prof_sync_match: GIRL_EXPANDED_DIALOGUE.prof_sync_match,
};

export function pickMascotDialogue(
  category,
  vars = {},
  _lastIdxMap = {},
  bondLevel = 1,
  dialogueBank = MASCOT_DIALOGUE_BANK,
  options = {}
) {
  const activeBank = dialogueBank || MASCOT_DIALOGUE_BANK;
  const rawPool =
    activeBank[category] ||
    activeBank.idle ||
    activeBank.poke_casual ||
    MASCOT_DIALOGUE_BANK.poke_casual;
  const eligible = rawPool.filter(
    (item) => (item.minBondLevel ?? item.minLevel ?? 1) <= bondLevel
  );
  const pool = eligible.length > 0 ? eligible : rawPool;

  if (!pool || pool.length === 0) {
    return {
      mascot: '/mascot/smile.png',
      title: 'Hey~',
      copy: 'Ready whenever you are!',
      index: 0,
    };
  }

  const companionId =
    options?.companionId ||
    (String(pool[0]?.mascot || '').includes('/boy/') ? 'boy' : 'girl');

  // If requested on a tier unlock, prioritize newly unlocked Bond tier lines when available
  const newlyUnlocked =
    bondLevel >= 2 && options?.prioritizeNewTier
      ? pool.filter((item) => (item.minBondLevel ?? item.minLevel ?? 1) === bondLevel)
      : [];
  const targetPool = newlyUnlocked.length > 0 ? newlyUnlocked : pool;

  const bagKey =
    options?.bagKey ||
    `${companionId}:${category}${newlyUnlocked.length > 0 ? `_tier${bondLevel}` : ''}`;

  const item =
    drawFromBag(bagKey, targetPool, {
      getId: (entry, idx) =>
        entry.id || `${idx}:${String(entry.title || '')}:${String(entry.copy || '').slice(0, 32)}`,
      getText: (entry) => entry.copy,
      avoidRecent: true,
      recordShown: true,
    }) || targetPool[0];

  const nextIdx = Math.max(0, pool.indexOf(item));
  const quickReplies = Array.isArray(item.quickReplies)
    ? item.quickReplies.map((qr) => ({
        ...qr,
        label: interpolateMascotText(qr.label, vars),
        replyText: interpolateMascotText(qr.replyText, vars),
      }))
    : null;
  const rawReplyChoices = Array.isArray(item.replyChoices)
    ? item.replyChoices
    : Array.isArray(item.quickReplies)
    ? item.quickReplies
    : [];
  const replyChoices = formatBanterChoices(rawReplyChoices, vars);
  return {
    mascot: item.mascot,
    title: interpolateMascotText(item.title, vars),
    copy: interpolateMascotText(item.copy, vars),
    quickReplies,
    replyChoices,
    index: nextIdx,
  };
}
