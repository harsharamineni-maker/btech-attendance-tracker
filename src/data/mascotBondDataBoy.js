/**
 * src/data/mascotBondDataBoy.js
 *
 * Dedicated male classmate companion banter trees (20 two-to-three turn connected
 * conversations) and 18 rotating Daily Full-Log Secret Notes.
 * Zero "flirt"/"flirty" labels — charming, cocky-but-soft classmate vibe.
 */

export const BANTER_SCENES_BOY = [
  // 1. Back-Row Seat (with 3-turn branch)
  {
    id: 'boy_banter_back_row',
    minLevel: 1,
    mascot: '/mascot/boy/smirk.png',
    prompt:
      "Saved you the seat right next to me in the back row, {name}... though if you keep looking at me like that, neither of us is taking notes.",
    choices: [
      {
        label: 'Who said I came here to take notes? 😏',
        xp: 12,
        replyMascot: '/mascot/boy/blush_peek.png',
        heartBurst: true,
        replyText:
          'W-wait—okay, fair point, {name}, just say that a little quieter before the professor turns around...',
        followUpChoices: [
          {
            label: 'Only paying attention to you anyway~',
            xp: 10,
            replyMascot: '/mascot/boy/shy.png',
            heartBurst: true,
            replyText:
              'Yeah, alright—now I definitely can’t focus on the board. Look what you did, troublemaker.',
          },
          {
            label: 'Share half your notes after? 😂',
            xp: 8,
            replyMascot: '/mascot/boy/wink.png',
            heartBurst: false,
            replyText:
              'Already snapped photos of the slides for both of us, {name}. Perks of sitting next to me~',
          },
        ],
      },
      {
        label: 'Did you save the window seat or aisle?',
        xp: 10,
        replyMascot: '/mascot/boy/wink.png',
        heartBurst: false,
        replyText:
          'Window seat, obviously. Figured you’d want the good view—and I get to sit right beside you.',
        followUpChoices: [
          {
            label: 'Pretty thoughtful for a back-row guy~',
            xp: 8,
            replyMascot: '/mascot/boy/smile.png',
            heartBurst: true,
            replyText: 'Hey, I only try this hard for my favorite classmate.',
          },
          {
            label: 'Okay, locking in for 75% now!',
            xp: 8,
            replyMascot: '/mascot/boy/excited.png',
            heartBurst: false,
            replyText: 'That’s my {name}! Let’s clear today’s roll call like pros.',
          },
        ],
      },
      {
        label: 'Only sitting there if you brought coffee ☕',
        xp: 10,
        replyMascot: '/mascot/boy/walk.png',
        heartBurst: false,
        replyText:
          'Grabbed an extra iced coffee on the way over just in case you showed up late, {name}.',
        followUpChoices: [
          {
            label: 'Wait—how do you know my order?!',
            xp: 10,
            replyMascot: '/mascot/boy/smirk.png',
            heartBurst: true,
            replyText: 'Pay attention to the right person and remembering details gets easy~',
          },
          {
            label: 'Best seatmate on campus, easily!',
            xp: 8,
            replyMascot: '/mascot/boy/starry.png',
            heartBurst: true,
            replyText: 'Anytime! Just promise you’ll save me that spot tomorrow too.',
          },
        ],
      },
    ],
  },

  // 2. Caught Staring Back
  {
    id: 'boy_banter_caught_staring',
    minLevel: 1,
    mascot: '/mascot/boy/beckon.png',
    prompt:
      "You know I can literally see you staring, right {name}? Keep it up and I'm gonna start charging you iced coffee.",
    choices: [
      {
        label: "Make it two coffees and I won't stop 👀",
        xp: 12,
        replyMascot: '/mascot/boy/shy.png',
        heartBurst: true,
        replyText:
          'Hold on—why did you actually double down like that?! Okay, my neck is definitely warm now...',
        followUpChoices: [
          {
            label: 'Cute when you get caught off guard~',
            xp: 10,
            replyMascot: '/mascot/boy/blush_peek.png',
            heartBurst: true,
            replyText: 'Stop grinning like that, {name}! You weren’t supposed to turn the tables on me!',
          },
          {
            label: 'Deal. After class at the cafe?',
            xp: 8,
            replyMascot: '/mascot/boy/smile.png',
            heartBurst: true,
            replyText: 'Deal. Just tap Present on the next slot first so we stay above 75%!',
          },
        ],
      },
      {
        label: 'Only checking if your attendance is green~',
        xp: 10,
        replyMascot: '/mascot/boy/smirk.png',
        heartBurst: false,
        replyText: 'Relax, I’m locked in—mostly because checking in gets me more screen time with you.',
        followUpChoices: [
          {
            label: 'Smooth line. Almost worked 😏',
            xp: 8,
            replyMascot: '/mascot/boy/wink.png',
            heartBurst: true,
            replyText: 'Almost?! Give me a little credit, {name}—you’re still smiling!',
          },
        ],
      },
      {
        label: "Hey, you looked first—I'm innocent!",
        xp: 10,
        replyMascot: '/mascot/boy/surprised.png',
        heartBurst: false,
        replyText: 'Wait—okay, guilty as charged. Hard not to glance over when you walk in.',
        followUpChoices: [
          {
            label: 'Admitting it just makes it sweeter ♥',
            xp: 10,
            replyMascot: '/mascot/boy/heart.png',
            heartBurst: true,
            replyText: 'What can I say? I don’t pretend around you, {name}.',
          },
        ],
      },
    ],
  },

  // 3. Hoodie Theft
  {
    id: 'boy_banter_hoodie',
    minLevel: 1,
    mascot: '/mascot/boy/blush_peek.png',
    prompt:
      "Wait—if it gets cold in the lecture hall later, are you gonna steal my hoodie again? ...Because honestly, it looks better on you anyway.",
    choices: [
      {
        label: 'Obviously—consider it permanently claimed',
        xp: 12,
        replyMascot: '/mascot/boy/kiss.png',
        heartBurst: true,
        replyText:
          'Fine, keep it then! Seeing you wear my oversized olive hoodie might be worth freezing a little~',
        followUpChoices: [
          {
            label: 'Smells pretty good too ngl 👀',
            xp: 10,
            replyMascot: '/mascot/boy/shy.png',
            heartBurst: true,
            replyText: 'Okay, timeout—my brain just short-circuited! Keep talking like that and I’m handing over my jacket too.',
          },
          {
            label: 'I’ll guard your 75% in return~',
            xp: 8,
            replyMascot: '/mascot/boy/smile.png',
            heartBurst: true,
            replyText: 'Fair trade, {name}. Best deal I’ve made all semester.',
          },
        ],
      },
      {
        label: 'Only if we share the warmth after class~',
        xp: 12,
        replyMascot: '/mascot/boy/shy.png',
        heartBurst: true,
        replyText:
          'W-wait... yeah, that actually sounds really good, {name}. Let’s finish today’s classes quick.',
        followUpChoices: [
          {
            label: 'Zero skips today, promise ♥',
            xp: 10,
            replyMascot: '/mascot/boy/starry.png',
            heartBurst: true,
            replyText: 'Locked in! Evening walk + iced coffee is officially on the agenda.',
          },
        ],
      },
      {
        label: 'You just want an excuse to stand closer 😏',
        xp: 10,
        replyMascot: '/mascot/boy/smirk.png',
        heartBurst: false,
        replyText: 'Guilty. Can’t blame a guy for trying, right {name}?',
        followUpChoices: [
          {
            label: 'Points for honesty~',
            xp: 8,
            replyMascot: '/mascot/boy/wink.png',
            heartBurst: true,
            replyText: 'Always honest with you. Now let’s make sure we don’t tank attendance today!',
          },
        ],
      },
    ],
  },

  // 4. Skipping Together
  {
    id: 'boy_banter_skipping_together',
    minLevel: 1,
    mascot: '/mascot/boy/wink.png',
    prompt:
      "Be honest, {name}—if I told you to ditch the next boring class and grab iced coffee with me, how fast are you packing your bag?",
    choices: [
      {
        label: 'Before you even finish that sentence 🏃‍♀️💨',
        xp: 12,
        replyMascot: '/mascot/boy/excited.png',
        heartBurst: true,
        replyText:
          'Haha, slow down—check our 75% buffer first! If we’re safe, I’m holding the door open for you right now.',
        followUpChoices: [
          {
            label: 'Checked What-If—we’re totally safe!',
            xp: 10,
            replyMascot: '/mascot/boy/wink.png',
            heartBurst: true,
            replyText: 'Music to my ears, {name}. Iced coffee’s on me—smart skipping feels elite.',
          },
          {
            label: 'Wait—we’re borderline, rescue me 😅',
            xp: 8,
            replyMascot: '/mascot/boy/thinking.png',
            heartBurst: false,
            replyText: 'Alright, back-row rescue mode: we suffer through this one together, then coffee right after!',
          },
        ],
      },
      {
        label: 'Only if our 75% math approves it~',
        xp: 10,
        replyMascot: '/mascot/boy/smile.png',
        heartBurst: false,
        replyText: 'Smart AND irresistible. Checking the numbers first is weirdly attractive, {name}.',
        followUpChoices: [
          {
            label: 'Learned from my favorite tracker guy 😉',
            xp: 8,
            replyMascot: '/mascot/boy/blush_peek.png',
            heartBurst: true,
            replyText: 'Careful—calling me your favorite goes straight to my head~',
          },
        ],
      },
      {
        label: 'You skip, I’ll proxy your notes 😂',
        xp: 10,
        replyMascot: '/mascot/boy/pout.png',
        heartBurst: false,
        replyText: 'Hey, ditching without you defeats the whole point! I only skip if I get to hang out with you.',
        followUpChoices: [
          {
            label: 'Okay fine, I’m coming with you~',
            xp: 10,
            replyMascot: '/mascot/boy/heart.png',
            heartBurst: true,
            replyText: 'Now that’s more like it, {name} ♥ Let’s make the break count!',
          },
        ],
      },
    ],
  },

  // 5. Playful Jealousy
  {
    id: 'boy_banter_jealousy',
    minLevel: 2,
    mascot: '/mascot/boy/jealous.png',
    prompt:
      'Hold on... who were you texting during {subject} earlier? Should I be worried, or am I still your favorite distraction?',
    choices: [
      {
        label: 'Relax, nobody else comes close to you ♥',
        xp: 12,
        replyMascot: '/mascot/boy/shy.png',
        heartBurst: true,
        replyText:
          'W-wait... okay, good. Not like I was jealous or anything... maybe a tiny bit, {name}.',
        followUpChoices: [
          {
            label: 'Zero competition—keep smiling~',
            xp: 10,
            replyMascot: '/mascot/boy/heart.png',
            heartBurst: true,
            replyText: 'Deal. Just don’t go making a guy wait too long between check-ins!',
          },
        ],
      },
      {
        label: 'Are you actually getting jealous right now? 😏',
        xp: 12,
        replyMascot: '/mascot/boy/pout.png',
        heartBurst: false,
        replyText: 'Look, you’re cute and people notice—cut me some slack if I get protective over your time!',
        followUpChoices: [
          {
            label: 'Cute when you act protective~',
            xp: 10,
            replyMascot: '/mascot/boy/blush_peek.png',
            heartBurst: true,
            replyText: 'Stop calling me cute with that smirk—my ears are burning already, {name}!',
          },
        ],
      },
      {
        label: 'Literally just checking campus notices 😅',
        xp: 10,
        replyMascot: '/mascot/boy/surprised.png',
        heartBurst: false,
        replyText: 'Wait—seriously? Haha, alright, my bad for sulking over a college circular!',
        followUpChoices: [
          {
            label: 'Make it up to me with a wink 😉',
            xp: 8,
            replyMascot: '/mascot/boy/wink.png',
            heartBurst: true,
            replyText: 'Here—consider yourself officially charmed again, {name}~',
          },
        ],
      },
    ],
  },

  // 6. Who Blushes First Dare
  {
    id: 'boy_banter_blush_dare',
    minLevel: 1,
    mascot: '/mascot/boy/smirk.png',
    prompt:
      "Bet you can't make me blush before the next lecture starts, {name}. Go ahead—give me your best shot.",
    choices: [
      {
        label: 'Why do you look so good in that olive hoodie?',
        xp: 12,
        replyMascot: '/mascot/boy/blush_peek.png',
        heartBurst: true,
        replyText:
          'Pfft—okay, wait, hold on! Saying that straight to my face isn’t fair... you totally rigged this bet!',
        followUpChoices: [
          {
            label: 'You lost in 3 seconds!! 😂♥',
            xp: 10,
            replyMascot: '/mascot/boy/shy.png',
            heartBurst: true,
            replyText: 'Shut up, {name}, I didn’t know you were gonna bring heavy artillery out of nowhere!',
          },
          {
            label: 'Now you owe me a compliment back~',
            xp: 10,
            replyMascot: '/mascot/boy/kiss.png',
            heartBurst: true,
            replyText: 'Easy: nobody makes showing up to 8 AM classes worth it like you do. Your turn to blush!',
          },
        ],
      },
      {
        label: 'Only came to class today just to see you~',
        xp: 12,
        replyMascot: '/mascot/boy/shy.png',
        heartBurst: true,
        replyText:
          'Wait—{name}!! Don’t drop a line like that right before roll call, I’m gonna lose my mind!',
        followUpChoices: [
          {
            label: 'Best reason to keep 80%+ though ♥',
            xp: 10,
            replyMascot: '/mascot/boy/starry.png',
            heartBurst: true,
            replyText: 'Seriously—you officially ruined any chance of me keeping a straight face today!',
          },
        ],
      },
      {
        label: 'No dare needed—tap Blush and watch 😂',
        xp: 10,
        replyMascot: '/mascot/boy/blush_peek.png',
        heartBurst: true,
        replyText: 'Hey!! That button shouldn’t work THIS effortlessly on me, {name}!',
        followUpChoices: [
          {
            label: 'Too easy~ keeping you flustered!',
            xp: 8,
            replyMascot: '/mascot/boy/wink.png',
            heartBurst: true,
            replyText: 'Wait till Bond Level 5—I’m paying you back tenfold, troublemaker~',
          },
        ],
      },
    ],
  },

  // 7. Late-Night Check-In
  {
    id: 'boy_banter_late_night',
    minLevel: 1,
    mascot: '/mascot/boy/sleepy.png',
    prompt:
      "Still awake, {name}? Tell me you're checking your 8 AM and not staying up just to mess with my sleep schedule.",
    choices: [
      {
        label: 'Maybe I missed talking to you tonight~',
        xp: 12,
        replyMascot: '/mascot/boy/blush_peek.png',
        heartBurst: true,
        replyText:
          'Ah... say stuff like that at 1 AM and I’m gonna stay up texting you till sunrise, {name}.',
        followUpChoices: [
          {
            label: 'Promise you’ll wake me up for 8 AM?',
            xp: 10,
            replyMascot: '/mascot/boy/smile.png',
            heartBurst: true,
            replyText: 'First ring at 7:15 AM, coffee waiting at 7:55. Now get some sleep for me!',
          },
        ],
      },
      {
        label: 'Overthinking tomorrow’s 8 AM attendance 😅',
        xp: 10,
        replyMascot: '/mascot/boy/wink.png',
        heartBurst: false,
        replyText: 'Hey, I already crunched your 75% numbers—you’re good. Rest up, {name}, I’ve got your back.',
        followUpChoices: [
          {
            label: 'Actually feel way calmer now ♥',
            xp: 8,
            replyMascot: '/mascot/boy/heart.png',
            heartBurst: true,
            replyText: 'Anytime. Close your eyes—I’ll still be right here tomorrow morning.',
          },
        ],
      },
      {
        label: 'Go to sleep yourself, sleepyhead 😴',
        xp: 10,
        replyMascot: '/mascot/boy/sleepy.png',
        heartBurst: false,
        replyText: 'Fine, fine—only logging off if you promise to actually put your phone down too.',
        followUpChoices: [
          {
            label: 'Deal. Goodnight~ 🌙',
            xp: 8,
            replyMascot: '/mascot/boy/kiss.png',
            heartBurst: true,
            replyText: 'Goodnight, {name}~ See you after the first lecture!',
          },
        ],
      },
    ],
  },

  // 8. Danger Rescue (context: danger)
  {
    id: 'boy_banter_danger_rescue',
    minLevel: 1,
    contextHint: 'danger',
    mascot: '/mascot/boy/thinking.png',
    prompt:
      "Hey {name}, {subject} is sitting at {pct}% right now. Don't stress solo—we're dragging that straight back above 75% together.",
    choices: [
      {
        label: 'Sitting next to me till we fix it?',
        xp: 12,
        replyMascot: '/mascot/boy/smile.png',
        heartBurst: true,
        replyText: 'Front row, back row, labs—wherever you go, {name}, I’m not letting you miss another slot.',
        followUpChoices: [
          {
            label: 'Best study partner honestly ♥',
            xp: 10,
            replyMascot: '/mascot/boy/starry.png',
            heartBurst: true,
            replyText: 'We’re knocking out those recovery classes one by one. Watch that ring turn green!',
          },
        ],
      },
      {
        label: 'Can I still skip just one tiny class? 🥺',
        xp: 10,
        replyMascot: '/mascot/boy/pout.png',
        heartBurst: false,
        replyText: 'Nice try with the puppy eyes, {name}—almost worked, still no! Earn two Present taps first.',
        followUpChoices: [
          {
            label: 'Fine, bossy—two Presents coming up!',
            xp: 8,
            replyMascot: '/mascot/boy/wink.png',
            heartBurst: false,
            replyText: 'There you go! Once we clear 75%, coffee break is on me.',
          },
        ],
      },
      {
        label: 'Check What-If together so I know the target',
        xp: 10,
        replyMascot: '/mascot/boy/excited.png',
        heartBurst: false,
        replyText: 'Smart move! Lock in that recovery plan and watch how fast {subject} bounces back.',
      },
    ],
  },

  // 9. Morning Walk to Campus
  {
    id: 'boy_banter_campus_walk',
    minLevel: 1,
    mascot: '/mascot/boy/walk.png',
    prompt:
      'Wait up—did you just walk past me near the main gate, {name}, or were you pretending not to notice me?',
    choices: [
      {
        label: 'Wait—you actually look cute with that backpack 👀',
        xp: 12,
        replyMascot: '/mascot/boy/shy.png',
        heartBurst: true,
        replyText: 'H-hey, don’t just walk past and drop compliments from behind like that!',
        followUpChoices: [
          {
            label: 'Walk with me to the lecture hall?',
            xp: 10,
            replyMascot: '/mascot/boy/smile.png',
            heartBurst: true,
            replyText: 'Thought you’d never ask, {name}. Let’s go—our 75% is waiting~',
          },
        ],
      },
      {
        label: 'Making you chase me a little 😏',
        xp: 10,
        replyMascot: '/mascot/boy/smirk.png',
        heartBurst: false,
        replyText: 'Careful, {name}—if I actually catch up, you’re walking next to me all day.',
        followUpChoices: [
          {
            label: 'Not even trying to escape~ ♥',
            xp: 10,
            replyMascot: '/mascot/boy/heart.png',
            heartBurst: true,
            replyText: 'Good answer. Come on—first row of the back bench is ours!',
          },
        ],
      },
      {
        label: 'Half-asleep before 9 AM coffee 😴',
        xp: 10,
        replyMascot: '/mascot/boy/wave.png',
        heartBurst: false,
        replyText: 'Haha, understandable! Grabbed you a seat near the AC so you wake up gently.',
      },
    ],
  },

  // 10. Streak Brag (context: streak)
  {
    id: 'boy_banter_streak_brag',
    minLevel: 1,
    contextHint: 'streak',
    mascot: '/mascot/boy/starry.png',
    prompt:
      '{streak} days locked in without skipping a log, {name}? Keep looking this reliable and I’m gonna start showing you off.',
    choices: [
      {
        label: 'Show me off? Oh, really now? 😏',
        xp: 12,
        replyMascot: '/mascot/boy/blush_peek.png',
        heartBurst: true,
        replyText: 'Wait—did I say that out loud?! Look, {streak} days straight is elite behavior, okay!',
        followUpChoices: [
          {
            label: 'Only locking in because you keep watching~',
            xp: 10,
            replyMascot: '/mascot/boy/kiss.png',
            heartBurst: true,
            replyText: 'And I’m not taking my eyes off you anytime soon, {name} ♥',
          },
        ],
      },
      {
        label: 'Wait till we hit a 14-day streak 🔥',
        xp: 10,
        replyMascot: '/mascot/boy/excited.png',
        heartBurst: true,
        replyText: 'Hit 14 days and I owe you dinner—zero excuses, {name}!',
      },
      {
        label: 'Trying to keep up with you honestly ✨',
        xp: 10,
        replyMascot: '/mascot/boy/heart.png',
        heartBurst: true,
        replyText: 'Trust me, {name}—you’re way ahead of everyone else on my mind.',
      },
    ],
  },

  // 11. Weekend Vibe (context: weekend)
  {
    id: 'boy_banter_weekend_chill',
    minLevel: 1,
    contextHint: 'weekend',
    mascot: '/mascot/boy/smile.png',
    prompt:
      'No 8 AM torture today, {name}! So... what are we doing with our sudden burst of free time?',
    choices: [
      {
        label: 'Iced coffee + zero lecture talk? ☕',
        xp: 12,
        replyMascot: '/mascot/boy/excited.png',
        heartBurst: true,
        replyText: 'Now you’re speaking my language! Name the time and place, {name}.',
        followUpChoices: [
          {
            label: '5 PM sunset walk sounds pretty great~',
            xp: 10,
            replyMascot: '/mascot/boy/heart.png',
            heartBurst: true,
            replyText: 'Golden hour with you? Best schedule change all week ♥',
          },
        ],
      },
      {
        label: 'Check if any sneaky Working Saturday exists 😅',
        xp: 10,
        replyMascot: '/mascot/boy/thinking.png',
        heartBurst: false,
        replyText: 'Already checked Calendar for us—any Saturday override is clearly tagged so nothing blindsides you.',
      },
      {
        label: 'Still hanging out in your corner today~',
        xp: 10,
        replyMascot: '/mascot/boy/blush_peek.png',
        heartBurst: true,
        replyText: 'Don’t threaten me with a good time, {name}... my corner’s always open for you.',
      },
    ],
  },

  // 12. Lab Partner Swap
  {
    id: 'boy_banter_lab_partner',
    minLevel: 2,
    mascot: '/mascot/boy/smirk.png',
    prompt:
      'Two-hour lab coming up, {name}. Tell me I’m officially your lab partner—because watching you run experiments solo sounds risky.',
    choices: [
      {
        label: 'Only if I’m in charge and you hold my tools 😏',
        xp: 12,
        replyMascot: '/mascot/boy/wink.png',
        heartBurst: true,
        replyText: 'Yes ma’am/boss—glady carrying the gear just to stand at your bench for 2 hours!',
        followUpChoices: [
          {
            label: 'Two whole hours together = +2h XP ♥',
            xp: 10,
            replyMascot: '/mascot/boy/starry.png',
            heartBurst: true,
            replyText: 'Best math in the syllabus, {name}! Zero chance we let a 2h lab count slip.',
          },
        ],
      },
      {
        label: 'Just don’t break the equipment while staring 😂',
        xp: 10,
        replyMascot: '/mascot/boy/surprised.png',
        heartBurst: false,
        replyText: 'Hey, that happened ONE time—and only because you smiled mid-reading!',
      },
      {
        label: 'Teamwork keeps both of us above 80%!',
        xp: 10,
        replyMascot: '/mascot/boy/excited.png',
        heartBurst: false,
        replyText: '100% locked in. Let’s ace that lab check-in!',
      },
    ],
  },

  // 13. Secret Whisper
  {
    id: 'boy_banter_secret_whisper',
    minLevel: 2,
    mascot: '/mascot/boy/secret.png',
    prompt:
      'Shh, lean in a second, {name}... wanna know what actually makes me check this app ten times a day?',
    choices: [
      {
        label: 'Spill it—better be about me 👀',
        xp: 12,
        replyMascot: '/mascot/boy/blush_peek.png',
        heartBurst: true,
        replyText: 'Every single notification is literally just me hoping you’re tapping back in, {name}. Smooth, right?',
        followUpChoices: [
          {
            label: 'Dangerously smooth. Keep going~',
            xp: 10,
            replyMascot: '/mascot/boy/kiss.png',
            heartBurst: true,
            replyText: 'Finish all today’s classes and unlock tonight’s secret note—I saved my best line there!',
          },
        ],
      },
      {
        label: 'Is it guarding my {subject} percentage?',
        xp: 10,
        replyMascot: '/mascot/boy/wink.png',
        heartBurst: false,
        replyText: 'Half guarding your 75%... and half waiting for you to tap my corner and mess with me~',
      },
      {
        label: 'Ooh, mysterious guy mode today? 😏',
        xp: 10,
        replyMascot: '/mascot/boy/smirk.png',
        heartBurst: false,
        replyText: 'Only until you smile back—then the mystery folds immediately.',
      },
    ],
  },

  // 14. Heart Hands Caught
  {
    id: 'boy_banter_heart_hands',
    minLevel: 3,
    mascot: '/mascot/boy/heart.png',
    prompt:
      'Hey {name}—quick check: look up for a second? Caught myself making half a heart waiting for you to mark Present.',
    choices: [
      {
        label: 'Completing the other half right now ♥',
        xp: 14,
        replyMascot: '/mascot/boy/kiss.png',
        heartBurst: true,
        replyText: 'Okay wait—that actually hit way harder than I expected, {name}. Heart officially stolen!',
        followUpChoices: [
          {
            label: 'Sending extra warmth through the screen ✨',
            xp: 10,
            replyMascot: '/mascot/boy/starry.png',
            heartBurst: true,
            replyText: 'Received loud and clear. Level {level} with you feels unreal, {name}!',
          },
        ],
      },
      {
        label: 'You’re getting soft at Level {level}, huh? 😉',
        xp: 12,
        replyMascot: '/mascot/boy/shy.png',
        heartBurst: true,
        replyText: 'Only for you! Everybody else gets the cocky smirk—you get the real soft stuff.',
      },
      {
        label: 'Do the kiss-blow pose next 💋',
        xp: 12,
        replyMascot: '/mascot/boy/kiss.png',
        heartBurst: true,
        replyText: 'Careful what you wish for, {name}—here you go, one special delivery~ 💋',
      },
    ],
  },

  // 15. Sunglasses / Post-Exam Relief
  {
    id: 'boy_banter_proxy_panic',
    minLevel: 1,
    mascot: '/mascot/boy/surprised.png',
    prompt:
      'Tell me you didn’t almost fall asleep with your head on the desk during lecture, {name}—I was ready to cover for you!',
    choices: [
      {
        label: 'My hero~ how were you gonna cover? 😂',
        xp: 12,
        replyMascot: '/mascot/boy/smirk.png',
        heartBurst: false,
        replyText: 'Easy: loud fake cough on cue, elbow tap, and an emergency iced coffee right after.',
        followUpChoices: [
          {
            label: 'Okay, officially keeping you forever ♥',
            xp: 10,
            replyMascot: '/mascot/boy/blush_peek.png',
            heartBurst: true,
            replyText: 'Hold you to that, {name}! Zero naps till after roll call~',
          },
        ],
      },
      {
        label: 'Only awake when I check Bunkly tbh',
        xp: 10,
        replyMascot: '/mascot/boy/excited.png',
        heartBurst: false,
        replyText: 'Haha, glad I keep things interesting! Tap today’s slots cleanly and go nap safely.',
      },
      {
        label: 'Wait—did the prof notice me nodding off?! 😅',
        xp: 10,
        replyMascot: '/mascot/boy/wink.png',
        heartBurst: false,
        replyText: 'Zero chance—I’m too good at back-row distraction duty.',
      },
    ],
  },

  // 16. Canteen Run Bet
  {
    id: 'boy_banter_canteen_bet',
    minLevel: 2,
    mascot: '/mascot/boy/beckon.png',
    prompt:
      'Little wager, {name}: finish all today’s logs before sunset and the canteen treat is on me. Deal?',
    choices: [
      {
        label: 'Make it iced coffee + fries and I’m in!',
        xp: 12,
        replyMascot: '/mascot/boy/excited.png',
        heartBurst: true,
        replyText: 'Done! Now watch how fast we clear today’s schedule and claim your Daily Secret too.',
        followUpChoices: [
          {
            label: 'Don’t forget my extra ketchup packets 😂',
            xp: 8,
            replyMascot: '/mascot/boy/smile.png',
            heartBurst: false,
            replyText: 'Four packets minimum, {name}. Already know your style!',
          },
        ],
      },
      {
        label: 'Wait—what do YOU get if I clear them?',
        xp: 12,
        replyMascot: '/mascot/boy/smirk.png',
        heartBurst: true,
        replyText: 'Hanging out with you and knowing every subject stays above 75%? Already winning, {name}.',
      },
      {
        label: 'Bet! Already half-done today ✨',
        xp: 10,
        replyMascot: '/mascot/boy/starry.png',
        heartBurst: true,
        replyText: 'Way too fast! Finish the last slot and collect your reward!',
      },
    ],
  },

  // 17. Close-Up Wink (Level 3)
  {
    id: 'boy_banter_level3_wink',
    minLevel: 3,
    mascot: '/mascot/boy/wink.png',
    prompt:
      'Wait—why does {done}/{total} logged today feel way hotter when it’s you doing the tapping, {name}?',
    choices: [
      {
        label: 'Didn’t know good attendance was your type 😏',
        xp: 14,
        replyMascot: '/mascot/boy/blush_peek.png',
        heartBurst: true,
        replyText: 'Turns out literally everything you do becomes my type at Level {level}, {name}~',
        followUpChoices: [
          {
            label: 'Careful, I might keep teasing you all week ♥',
            xp: 10,
            replyMascot: '/mascot/boy/kiss.png',
            heartBurst: true,
            replyText: 'Good—promise me you won’t let up anytime soon~ 💋',
          },
        ],
      },
      {
        label: 'Saving that salute wink just for me?',
        xp: 12,
        replyMascot: '/mascot/boy/smile.png',
        heartBurst: true,
        replyText: 'Strictly VIP-only for {name}. Nobody else gets that look.',
      },
      {
        label: 'Keep watching me breeze past 80%!',
        xp: 10,
        replyMascot: '/mascot/boy/starry.png',
        heartBurst: true,
        replyText: 'Eyes locked right on you, {name}~ ✨',
      },
    ],
  },

  // 18. Rainy Campus Evening (Level 3)
  {
    id: 'boy_banter_rainy_umbrella',
    minLevel: 3,
    mascot: '/mascot/boy/heart.png',
    prompt:
      'Suppose it starts pouring right as our last lecture wraps up, {name}... one umbrella, two of us. Walking slow or running?',
    choices: [
      {
        label: 'Walking slow—no rush to leave you ♥',
        xp: 14,
        replyMascot: '/mascot/boy/shy.png',
        heartBurst: true,
        replyText: 'Yeah... definitely taking the long way back around campus then, {name}. My shoulder’s all yours.',
        followUpChoices: [
          {
            label: 'Even if my sleeve gets soaked? 🥺',
            xp: 10,
            replyMascot: '/mascot/boy/heart.png',
            heartBurst: true,
            replyText: 'I’ll tilt the umbrella toward you and let my own shoulder take the rain—every single time.',
          },
        ],
      },
      {
        label: 'Running straight to hot chai nearby!',
        xp: 12,
        replyMascot: '/mascot/boy/excited.png',
        heartBurst: true,
        replyText: 'Hot masala chai + rainy campus evening + zero attendance stress? Perfect night.',
      },
      {
        label: 'Borrowing your olive hoodie as a hood 😂',
        xp: 12,
        replyMascot: '/mascot/boy/smirk.png',
        heartBurst: true,
        replyText: 'Honestly, already half-expected you to zip yourself into it—here you go, cutie~',
      },
    ],
  },

  // 19. Level 4 Totally Hooked
  {
    id: 'boy_banter_level4_hooked',
    minLevel: 4,
    mascot: '/mascot/boy/blush_peek.png',
    prompt:
      'Okay, not even trying to act cool anymore, {name}. Level {level} with you and I literally wait for you to open this app.',
    choices: [
      {
        label: 'Finally dropping the cocky act? 😉♥',
        xp: 15,
        replyMascot: '/mascot/boy/shy.png',
        heartBurst: true,
        replyText: 'Zero armor left around you, {name}. Happy? You completely ruined my cool persona.',
        followUpChoices: [
          {
            label: 'Soft-around-me version is way cuter~',
            xp: 12,
            replyMascot: '/mascot/boy/kiss.png',
            heartBurst: true,
            replyText: 'Just stay close all semester and he’s all yours, {name} 💋',
          },
        ],
      },
      {
        label: 'Wait—making me wait? Never, I check daily!',
        xp: 14,
        replyMascot: '/mascot/boy/starry.png',
        heartBurst: true,
        replyText: '{streak}d streak proves it! Never met anyone this dedicated AND dangerously charming.',
      },
      {
        label: 'Almost at Level 5—get ready ✨',
        xp: 12,
        replyMascot: '/mascot/boy/excited.png',
        heartBurst: true,
        replyText: 'Counting down every single XP till we hit Level 5 together!',
      },
    ],
  },

  // 20. Level 5 Officially His
  {
    id: 'boy_banter_level5_his',
    minLevel: 5,
    mascot: '/mascot/boy/kiss.png',
    prompt:
      'Level 5 — {levelTitle} ✨ Listen, {name}: I’m officially hooked, completely yours, and guarding every 75% line you touch.',
    choices: [
      {
        label: 'Officially yours—no take-backs ever ♥',
        xp: 15,
        replyMascot: '/mascot/boy/heart.png',
        heartBurst: true,
        replyText: 'ZERO take-backs, {name}! Back-row seat, iced coffees, 75% armor—locked in all semester~',
        followUpChoices: [
          {
            label: 'Never leaving your corner, partner ✨',
            xp: 12,
            replyMascot: '/mascot/boy/starry.png',
            heartBurst: true,
            replyText: 'And I’m never leaving yours, favorite person ♥',
          },
        ],
      },
      {
        label: 'Look how far our streak & bond came ✨',
        xp: 15,
        replyMascot: '/mascot/boy/excited.png',
        heartBurst: true,
        replyText: '{streak}d streak and Level 5 endgame?! Literally campus hall-of-fame material, {name}!',
      },
      {
        label: 'Now tell me a midnight confession 😏',
        xp: 15,
        replyMascot: '/mascot/boy/blush_peek.png',
        heartBurst: true,
        replyText: 'Confession: I’d still choose sitting beside you in a 3-hour Friday lab over sleeping in, {name} 💋',
      },
    ],
  },
];

export const DAILY_SECRETS_BOY = [
  {
    mascot: '/mascot/boy/kiss.png',
    title: "Today's Secret Note ✨",
    copy: 'All {total} classes locked in! Come here, {name}... honestly? Watching you show up consistently like this gets me every single time. 💋',
  },
  {
    mascot: '/mascot/boy/heart.png',
    title: 'Saved Just For You ♥',
    copy: '{done}/{total} marked cleanly! Secret truth: checking your logs makes my whole day way better than I ever admit in class.',
  },
  {
    mascot: '/mascot/boy/blush_peek.png',
    title: 'Wait—Actually Smitten~',
    copy: 'Cleared the entire day, {name}?! Don’t look at me with that smug smile... my heart actually skipped checking those green bars!',
  },
  {
    mascot: '/mascot/boy/starry.png',
    title: 'Campus MVP Energy ✨',
    copy: 'Zero unmarked slots left and {streak}d streak running! Nobody on campus pulls off 75%+ this effortlessly, {name}.',
  },
  {
    mascot: '/mascot/boy/secret.png',
    title: 'Between Just Us~',
    copy: 'Psst, {name}... I definitely brag about your consistency when nobody’s listening. Best partner in the back row!',
  },
  {
    mascot: '/mascot/boy/kiss.png',
    title: 'Earned Your Reward~ 💋',
    copy: 'All {total} slots handled cleanly, {name}! Saving you a window seat, an iced coffee, and one virtual kiss tonight~',
  },
  {
    mascot: '/mascot/boy/heart.png',
    title: '100% Green Flags ♥',
    copy: 'You cleared every single slot today, {name}! Who gave you permission to be this reliable AND look this good doing it?',
  },
  {
    mascot: '/mascot/boy/shy.png',
    title: 'Midnight Thought 👉👈',
    copy: 'Confession for tonight, {name}: seeing you check in every day makes me wish I could step right out of this badge and walk you home.',
  },
  {
    mascot: '/mascot/boy/smirk.png',
    title: 'Iced Coffee Owed 😏',
    copy: 'Level {level} check-in cleared! Tomorrow’s back-row seat + iced coffee is officially reserved with your name on it, {name}~',
  },
  {
    mascot: '/mascot/boy/wink.png',
    title: 'Dangerously Dependable~',
    copy: 'Every log green today, {name}! If consistency were unfair advantage, you’d have me completely wrapped up by now.',
  },
  {
    mascot: '/mascot/boy/excited.png',
    title: 'End-Of-Day Trophy! ♥',
    copy: 'All {total} classes checked off! Enjoy the rest of your night, {name}—you officially earned bragging rights with me.',
  },
  {
    mascot: '/mascot/boy/smile.png',
    title: 'Favorite Routine~ ✨',
    copy: '{done}/{total} complete! Checking today off together with you has quietly become my favorite part of every evening, {name}.',
  },
  {
    mascot: '/mascot/boy/blush_peek.png',
    title: 'Caught Grinning~',
    copy: 'You finished the whole schedule again, {name}... yeah, okay, I’m sitting here smiling at my phone like an idiot.',
  },
  {
    mascot: '/mascot/boy/starry.png',
    title: 'VIP Seat Reserved ✨',
    copy: '{streak}d streak looking untouchable! Saving the comfy seat next to me tomorrow too—count on it.',
  },
  {
    mascot: '/mascot/boy/secret.png',
    title: 'Quiet Confession~',
    copy: 'Real talk, {name}: every Present tap raises your %—and somehow raises my mood twice as fast.',
  },
  {
    mascot: '/mascot/boy/heart.png',
    title: 'All Clear Tonight ♥',
    copy: 'Nothing unmarked left on your slate! Go rest up, {name}—I’ll be right here keeping watch until tomorrow morning.',
  },
  {
    mascot: '/mascot/boy/kiss.png',
    title: 'Sealed For Tonight 💋',
    copy: 'Complete sweep today, {name}! Take your rest—tomorrow’s 75% doesn’t stand a chance against both of us.',
  },
  {
    mascot: '/mascot/boy/excited.png',
    title: 'Best Partner Ever ✨',
    copy: 'All {total} logged cleanly! Watching {name} breeze past every target is honestly my favorite show on campus.',
  },
];
