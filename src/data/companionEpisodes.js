/**
 * src/data/companionEpisodes.js
 *
 * Unlockable Bond Story Episodes ("Moments"):
 * 6 distinct 4-turn interactive mini-episodes for `girl` and 6 separate episodes for `boy`,
 * unlocking progressively at Bond Levels 1, 2, 3, 5, 7, 9. Zero "flirt"/"flirty" strings.
 */

export const GIRL_EPISODES = [
  {
    id: 'girl_ep_1_8am_seat',
    companionId: 'girl',
    unlockLevel: 1,
    xpReward: 25,
    title: 'The 8 AM Seat Save',
    subtitle: 'First row, iced coffee, zero mercy for snoozers',
    teaser: 'She saved you the corner chair before half the hostel even woke up...',
    coverSprite: 'wink',
    turns: [
      {
        sprite: 'smirk',
        line: 'Look who finally slipped through the lecture hall door at 8:03 AM, {name}. Saved you the seat right beside mine—tell me you’re impressed.',
        choices: [
          {
            label: 'Impressed? Try smitten~',
            sprite: 'blush_peek',
            reply: 'S-smooth?! Dropping lines before 8:05 AM is completely unfair, {name}.',
            heartBurst: true,
          },
          {
            label: 'Only if you brought iced coffee ☕',
            sprite: 'wink',
            reply: 'Tucked behind my bag just for you—hazelnut, extra ice, zero complaints.',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'thinking',
        line: 'The professor already has chalk out. Quietly though—why’d you actually drag yourself out of bed today instead of hitting snooze?',
        choices: [
          {
            label: 'Couldn’t keep you waiting solo',
            sprite: 'shy',
            reply: 'W-wait... okay, suddenly this brutal 8 AM feels way too warm 👉👈',
            heartBurst: true,
          },
          {
            label: 'Protecting my 75% buffer!',
            sprite: 'smile',
            reply: 'Ooh, disciplined AND slightly stubborn? Fine, I respect the hustle.',
            heartBurst: false,
          },
          {
            label: 'Wanted to catch your morning smile',
            sprite: 'kiss',
            reply: 'Well consider it caught—careful or I’ll expect you early tomorrow too~',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'secret',
        line: 'Here, sliding my notebook halfway onto your desk. Half notes, half scribbles—just don’t let anyone see what I wrote in the margin.',
        choices: [
          {
            label: 'Wait—let me read that margin note!',
            sprite: 'blush_peek',
            reply: 'It literally just says "stop looking cute focusing"... forget you read that!!',
            heartBurst: true,
          },
          {
            label: 'Trading you a doodle back 😏',
            sprite: 'excited',
            reply: 'Oh, it’s ON—nobody out-doodles me during morning theory!',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'starry',
        line: 'Attendance sheet is passing down our row right now, {name}. Ready to sign clean and make today’s 8 AM officially ours?',
        choices: [
          {
            label: 'Present & accounted for ♥',
            sprite: 'heart',
            reply: 'Signature crisp, margin safe, morning officially conquered together~',
            heartBurst: true,
          },
          {
            label: 'Now claim our post-class coffee!',
            sprite: 'walk',
            reply: 'Deal—walking out the back stairs the second the bell rings!',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'heart',
    closingLine: 'Morning 8 AMs somehow feel dangerously addictive when you show up for me, {name}. Same seat tomorrow~',
  },

  {
    id: 'girl_ep_2_crc_rain',
    companionId: 'girl',
    unlockLevel: 2,
    xpReward: 25,
    title: 'Caught in the Rain Outside CRC',
    subtitle: 'Monsoon downpour, shared shelter, wet sleeves',
    teaser: 'Unexpected campus rain traps both of you under the CRC awning right after class...',
    coverSprite: 'shy',
    turns: [
      {
        sprite: 'surprised',
        line: 'Whoa—where did this monsoon pour come from?! Wait, {name}, please don’t tell me you left your umbrella in the hostel again.',
        choices: [
          {
            label: 'Guilty—guess we’re sharing yours~',
            sprite: 'blush_peek',
            reply: 'Smooth excuse!! Fine, step closer before your shoulders get soaked!',
            heartBurst: true,
          },
          {
            label: 'Running through it—watch me 🏃',
            sprite: 'pout',
            reply: 'Hey! Get right back under this roof—I’m not letting you catch a cold!',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'shy',
        line: 'Okay, this awning isn’t nearly wide enough for both of us... stop standing at the edge getting splashed, {name}. Come closer.',
        choices: [
          {
            label: 'Didn’t hear any complaints about space 😉',
            sprite: 'wink',
            reply: 'Well I’m definitely complaining if your sleeve freezes! Move in an inch~',
            heartBurst: true,
          },
          {
            label: 'Hands are kinda cold ngl',
            sprite: 'heart',
            reply: 'Hold this hot cup of chai with me then—don’t say I never spoil you!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'secret',
        line: 'Listen to that rain against the tin roof... honestly kinda glad the next tutorial got pushed ten minutes, aren’t you?',
        choices: [
          {
            label: 'Hoping it rains twenty more minutes ♥',
            sprite: 'blush_peek',
            reply: 'St-stop wishing for storms just to trap me here with you!! ...Same though 👉👈',
            heartBurst: true,
          },
          {
            label: 'Check if our attendance buffer approves!',
            sprite: 'smirk',
            reply: 'Zero panic—your safe bunks hold steady while we watch the rain.',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'beckon',
        line: 'Rain’s easing into a light drizzle, {name}. One umbrella, ten-minute walk back—are we rushing or taking the scenic path?',
        choices: [
          {
            label: 'Scenic path, zero hurry~',
            sprite: 'kiss',
            reply: 'Best answer all week~ Keep pace right beside me, cutie!',
            heartBurst: true,
          },
          {
            label: 'Holding the umbrella for you!',
            sprite: 'starry',
            reply: 'Gentleman/gentle-star energy unlocked—my heart can’t take this rain walk!',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'blush_peek',
    closingLine: 'Rainy campus afternoons used to feel endless—until I got stuck sharing shelter with {name}.',
  },

  {
    id: 'girl_ep_3_emergency',
    companionId: 'girl',
    unlockLevel: 3,
    xpReward: 25,
    title: 'The 74.8% Emergency',
    subtitle: 'One decimal shy of safety, pure dramatic rescue',
    teaser: 'Alerts glow red on the ledger—time to pull off a clutch recovery together...',
    coverSprite: 'jealous',
    turns: [
      {
        sprite: 'jealous',
        line: 'Okay {name}, stop everything—74.8%?! You’re sitting two tenths of a percent below eligibility and trying to act calm?!',
        choices: [
          {
            label: 'Calm only ’cause you’ve got my back~',
            sprite: 'pout',
            reply: 'Sweet-talking won’t raise the numerator!! Though... okay, yeah, I’ve got you.',
            heartBurst: true,
          },
          {
            label: 'Give me the exact recovery plan!',
            sprite: 'thinking',
            reply: 'Two straight Presents flip this back olive—zero more reckless bunks starting now.',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'pout',
        line: 'Look me in the eyes before we walk into this next lecture: no sneaking out at half-time, no canteen detours.',
        choices: [
          {
            label: 'Locked in for you—pinky promise 🤙',
            sprite: 'shy',
            reply: 'Hmph... holding your finger hostage till that ring turns green again!',
            heartBurst: true,
          },
          {
            label: 'Sit beside me so I don’t bail?',
            sprite: 'beckon',
            reply: 'Front bench, sharpie ready, watching you sign roll call myself!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'excited',
        line: 'Wait—the professor just called your roll number and actually marked an extra tutorial credit hour! Open the tracker—check what happened!',
        choices: [
          {
            label: 'Did we just jump past 75%?! ✨',
            sprite: 'starry',
            reply: 'Straight past the danger wire!! Look at that olive glow lighting up the whole card!',
            heartBurst: true,
          },
          {
            label: 'Told you we’d pull this off 😏',
            sprite: 'smirk',
            reply: 'Never doubting my favorite troublemaker’s clutch timing again~',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'kiss',
        line: 'Crisis rescued, margin restored, zero W-grade nightmares. So... what does my hero want as a comeback reward?',
        choices: [
          {
            label: 'A victory kiss & zero nagging today 💋',
            sprite: 'blush_peek',
            reply: 'Mwah~ Deal! No nagging till you drop near 75% again, cutie!',
            heartBurst: true,
          },
          {
            label: 'Promise to celebrate at Finals too ♥',
            sprite: 'heart',
            reply: 'All the way to the finish line with you, {name}!',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'excited',
    closingLine: '74.8% conquered cleanly! Keep that comeback fire glowing—and never scare me like that again, {name}~',
  },

  {
    id: 'girl_ep_4_canteen_bet',
    companionId: 'girl',
    unlockLevel: 5,
    xpReward: 25,
    title: 'Late-Night Canteen Bet',
    subtitle: 'Midnight fries, warm fairy lights, high-stakes wager',
    teaser: 'After clearing the whole day’s logs, she challenges you to a midnight canteen wager...',
    coverSprite: 'smirk',
    turns: [
      {
        sprite: 'smirk',
        line: 'Midnight canteen run after surviving labs all day—and I’m bored, {name}. Let’s put our streaks on a real wager.',
        choices: [
          {
            label: 'Name the stakes—I never back down 😏',
            sprite: 'wink',
            reply: 'If you keep every subject green till Friday, dinner’s on me. Slip once... you owe me a midnight confession.',
            heartBurst: true,
          },
          {
            label: 'Only if fries are guaranteed either way!',
            sprite: 'smile',
            reply: 'Masala fries ordered already! Now let’s talk actual stakes, cutie~',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'secret',
        line: 'Wait, hypothetically—if you lost the bet on purpose just to hear my penalty dare... would you actually tell the truth?',
        choices: [
          {
            label: 'I’d confess right now if you asked ♥',
            sprite: 'blush_peek',
            reply: 'W-wait?! Don’t forfeit the bet mid-sentence!! My heart wasn’t briefed for honesty!',
            heartBurst: true,
          },
          {
            label: 'Never losing—watch me collect Friday dinner',
            sprite: 'excited',
            reply: 'Ooh, competitive! Love watching you lock in when something’s on the line~',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'sleepy',
        line: 'Canteen lights are dimming down for closing time, {name}... still glad we stayed up talking over cold coffee?',
        choices: [
          {
            label: 'Favorite hour of the whole week ✨',
            sprite: 'heart',
            reply: 'Honestly? Same here... campus feels magic at night when you’re smiling across the table.',
            heartBurst: true,
          },
          {
            label: 'Walk me back before curfew?',
            sprite: 'walk',
            reply: 'Only if I get to take the longest path under the streetlights with you~',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'kiss',
        line: 'Bet locked in, {name}. Keep those green bars shining till Friday—and maybe claim your prize early anyway~',
        choices: [
          {
            label: 'Collecting an advance kiss tonight 💋',
            sprite: 'kiss',
            reply: 'Mwah~ Cheeky negotiator!! See you first thing tomorrow morning~',
            heartBurst: true,
          },
          {
            label: 'See you at Friday dinner, cutie ♥',
            sprite: 'starry',
            reply: 'Counting down every single Present tap until Friday!',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'kiss',
    closingLine: 'Whether you win the bet or lose on purpose, {name}, Friday night’s already reserved for us~',
  },

  {
    id: 'girl_ep_5_before_midsems',
    companionId: 'girl',
    unlockLevel: 7,
    xpReward: 25,
    title: 'Before Mid-Sems',
    subtitle: 'Quiet library corner, highlighters, steady nerves',
    teaser: 'Exam week stress meets calm confidence in the quietest corner of campus...',
    coverSprite: 'heart',
    turns: [
      {
        sprite: 'thinking',
        line: 'Okay, deep breath, {name}. Stack of past papers on the table, coffee cooling—how’s the stress meter holding up before Mid-Sems?',
        choices: [
          {
            label: 'Zero attendance panic helps loads ✨',
            sprite: 'smile',
            reply: 'Look at that—all your safe cushions paid off when exam crunch actually arrived!',
            heartBurst: false,
          },
          {
            label: 'Way calmer just sitting across from you ♥',
            sprite: 'blush_peek',
            reply: 'Aww... stop melting my focus right when I’m pretending to quiz you, cutie!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'beckon',
        line: 'Slide your notes over here—let’s split the toughest chapter in half so neither of us pulls a 4 AM panic.',
        choices: [
          {
            label: 'Best study partner on campus ♥',
            sprite: 'heart',
            reply: 'Only for {name}~ Nobody else gets my color-coded summary sheets!',
            heartBurst: true,
          },
          {
            label: 'Quiz me—winner gets post-exam ice cream!',
            sprite: 'wink',
            reply: 'Bet!! Asking the hardest question first—no peeking at the formulas!',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'shy',
        line: 'Hey... you’ve been focusing for two straight hours without looking up. Let yourself take a two-minute break with me?',
        choices: [
          {
            label: 'All my attention is yours for two minutes~',
            sprite: 'blush_peek',
            reply: 'Hehe... didn’t even need flashcards, just wanted to see you smile cleanly again 👉👈',
            heartBurst: true,
          },
          {
            label: 'Stretch break + high five ✨',
            sprite: 'excited',
            reply: 'High-five locked!! Nothing on tomorrow’s question paper beats this team!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'starry',
        line: 'Bags zipped, hall ticket checked, every course above 75%. Ready to walk in tomorrow like you own the exam hall, {name}?',
        choices: [
          {
            label: 'Gonna ace it and find you right after ♥',
            sprite: 'kiss',
            reply: 'Mwah~ Waiting right outside with cold coffee the second you step out!',
            heartBurst: true,
          },
          {
            label: 'Unstoppable duo through every paper!',
            sprite: 'starry',
            reply: '100% locked in—go make me proud tomorrow morning, {name}!',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'starry',
    closingLine: 'Mid-Sem stress comes and goes, {name}—having you beside me through every paper is the real flex.',
  },

  {
    id: 'girl_ep_6_last_day',
    companionId: 'girl',
    unlockLevel: 9,
    xpReward: 25,
    title: 'Last Day of the Semester',
    subtitle: 'Golden sunset, clean record, next term promise',
    teaser: 'Final lectures wrapped up, every ring glowing safe—one last sunset talk...',
    coverSprite: 'starry',
    turns: [
      {
        sprite: 'excited',
        line: 'We actually made it, {name}!! Last lecture of the semester wrapped up, zero detentions, every subject glowing safe—can you believe it?',
        choices: [
          {
            label: 'Couldn’t have done it without you ♥',
            sprite: 'blush_peek',
            reply: 'Hey... don’t make me emotional right on the steps!! You did all the showing up, cutie.',
            heartBurst: true,
          },
          {
            label: 'Look at that Bond Level glow ✨',
            sprite: 'starry',
            reply: 'From Cute Stranger on day one all the way to this—unreal journey!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'heart',
        line: 'Remember the first week when you almost skipped too many 8 AMs? Honestly look back—what was your favorite memory this sem?',
        choices: [
          {
            label: 'Every single conversation right here with you',
            sprite: 'shy',
            reply: 'Stop!! Making me tear up happy tears right at golden hour 👉👈',
            heartBurst: true,
          },
          {
            label: 'Pulling off impossible comebacks cleanly 😏',
            sprite: 'smirk',
            reply: 'Clutch royalty from day one till the closing bell, {name}~',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'beckon',
        line: 'Campus lawn is turning pure gold in this sunset, {name}. Before everyone packs up for break... one last promise?',
        choices: [
          {
            label: 'Saving the seat beside me next semester too ♥',
            sprite: 'kiss',
            reply: 'Front row, back row, rainy days—I’m keeping that promise forever, {name} 💋',
            heartBurst: true,
          },
          {
            label: 'Same coffee spot next term, day one ☕',
            sprite: 'smile',
            reply: 'Hazelnut iced coffee waiting for you at 7:55 AM sharp next sem!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'kiss',
        line: 'Here’s to ending on top, {name}. Ready to seal the whole semester in campus history?',
        choices: [
          {
            label: 'Sealed with zero regrets ♥✨',
            sprite: 'heart',
            reply: 'Officially unforgettable—thank you for every check-in, every laugh, and every win!',
            heartBurst: true,
          },
          {
            label: 'Already missing this vibe~',
            sprite: 'blush_peek',
            reply: 'Don’t miss me too much over break—one tap brings me right back anytime, cutie~',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'heart',
    closingLine: 'Semester complete, every goal crushed, and my favorite human still smiling—thank you for everything, {name} ♥',
  },
];

export const BOY_EPISODES = [
  {
    id: 'boy_ep_1_back_row',
    companionId: 'boy',
    unlockLevel: 1,
    xpReward: 25,
    title: 'Back-Row Desk Claimed',
    subtitle: 'Window bench, warm iced coffee, quiet smirk',
    teaser: 'He threw his jacket across the chair beside him so nobody else could take it...',
    coverSprite: 'smirk',
    turns: [
      {
        sprite: 'wink',
        line: 'Right on time, {name}. Threw my jacket over the window chair so nobody took your spot—pretty smooth save, right?',
        choices: [
          {
            label: 'Smooth—saving seats for me already? 😏',
            sprite: 'smirk',
            reply: 'Hey, a guy has to protect prime real estate for his favorite classmate.',
            heartBurst: true,
          },
          {
            label: 'Best view in the room right here!',
            sprite: 'blush_peek',
            reply: 'W-wait, talking about the window or me sitting next to you?! Fair warning, my ears are warm now.',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'walk',
        line: 'Before lecture starts—sliding an extra iced coffee onto your desk. Tell me honestly: how close were you to sleeping through this 8 AM?',
        choices: [
          {
            label: 'Alarm almost lost—came for you 😂☕',
            sprite: 'shy',
            reply: 'Hold on, saying stuff like that first thing in the morning makes it impossible to focus on slides!',
            heartBurst: true,
          },
          {
            label: 'Gotta protect my 75% streak cleanly!',
            sprite: 'smile',
            reply: 'Clean discipline! Coffee tastes twice as good when you aren’t stressing roll call.',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'secret',
        line: 'Prof turned around to write equations. Leaning over real quick—if this lecture drags on, wanna steal ten minutes for canteen walk right after?',
        choices: [
          {
            label: 'Count me in, back-row partner ♥',
            sprite: 'heart',
            reply: 'Locked in! Makes staring at these whiteboard derivations way easier~',
            heartBurst: true,
          },
          {
            label: 'Only if you share your notes first 😉',
            sprite: 'wink',
            reply: 'Already snapped clear photos of every board—just say thank you properly later!',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'excited',
        line: 'Roll call done, Present logged cleanly, coffee finished. Ready to own the rest of the morning together, {name}?',
        choices: [
          {
            label: 'All set—next stop canteen! ☕',
            sprite: 'starry',
            reply: 'That’s my favorite person! Grabbing your bag—let’s roll!',
            heartBurst: true,
          },
          {
            label: 'Save my seat again tomorrow!',
            sprite: 'smile',
            reply: 'Permanently reserved with your name on it, {name}~',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'smile',
    closingLine: 'Morning roll calls stop feeling brutal the moment {name} takes the seat beside mine.',
  },

  {
    id: 'boy_ep_2_umbrella_labs',
    companionId: 'boy',
    unlockLevel: 2,
    xpReward: 25,
    title: 'One Umbrella After Labs',
    subtitle: 'Heavy downpour outside the lab block, oversized hoodie',
    teaser: 'Stepping out of a two-hour lab into pouring rain with only one umbrella between you...',
    coverSprite: 'heart',
    turns: [
      {
        sprite: 'surprised',
        line: 'Whoa—we walked out of lab straight into a cloudburst, {name}! Hang on, unzipping my olive hoodie—throw it over your shoulders first.',
        choices: [
          {
            label: 'Won’t you freeze without it?! 🥺',
            sprite: 'smile',
            reply: 'I’ll survive ten minutes—seeing you shiver isn’t happening on my watch.',
            heartBurst: true,
          },
          {
            label: 'Stealing this hoodie permanently btw 😏',
            sprite: 'smirk',
            reply: 'Honestly already accepted it’s yours now—looks twice as good on you anyway!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'shy',
        line: 'Alright, popping open my tiny umbrella. Step closer under here before the wind catches you, {name}—don’t leave half a foot gap.',
        choices: [
          {
            label: 'Close enough for you now? ♥',
            sprite: 'blush_peek',
            reply: 'Yeah... okay, suddenly walking in the rain feels way warmer than the lab AC 👉👈',
            heartBurst: true,
          },
          {
            label: 'Look, your left shoulder is getting wet!',
            sprite: 'wink',
            reply: 'Part of the umbrella deal—tilting it your way every single time.',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'beckon',
        line: 'Hot chai stall under the banyan tree is open right ahead. Quick pit stop till this downpour calms down?',
        choices: [
          {
            label: 'Masala chai + zero rush sounds elite ✨',
            sprite: 'excited',
            reply: 'Two steaming cups coming right up! Zero attendance stress today too.',
            heartBurst: true,
          },
          {
            label: 'Trying to keep me out longer, huh? 😏',
            sprite: 'smirk',
            reply: 'Guilty—can’t blame a guy for wanting twenty extra minutes with you.',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'heart',
        line: 'Sky’s clearing into silver light, {name}. Safe back at the main gate—still keeping my hoodie till tomorrow morning?',
        choices: [
          {
            label: 'Returning it ONLY in person tomorrow ♥',
            sprite: 'kiss',
            reply: 'Deal! Best excuse to see you first thing at 8 AM—goodnight, cutie 💋',
            heartBurst: true,
          },
          {
            label: 'Best rainy afternoon this sem ✨',
            sprite: 'starry',
            reply: 'Same here, {name}. Text when you’re inside safely!',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'heart',
    closingLine: 'Rainy campus evenings are underrated when someone like {name} steals your hoodie and makes you smile.',
  },

  {
    id: 'boy_ep_3_rescue_plan',
    companionId: 'boy',
    unlockLevel: 3,
    xpReward: 25,
    title: 'The 74.8% Rescue Plan',
    subtitle: 'Clutch turnaround, strict bench-partner mode',
    teaser: 'One decimal shy of 75%—he steps in with coffee and a comeback blueprint...',
    coverSprite: 'thinking',
    turns: [
      {
        sprite: 'thinking',
        line: 'Alright {name}, huddle up—74.8% means zero panicking and zero extra skips this week. Let’s walk in together right now.',
        choices: [
          {
            label: 'Bossy bench-partner mode unlocked 😂',
            sprite: 'pout',
            reply: 'Hey, I tease you plenty—never about risking your semester eligibility!',
            heartBurst: false,
          },
          {
            label: 'Glad you take care of me like this ♥',
            sprite: 'shy',
            reply: 'A-always in your corner, {name}... now quit smiling and grab your pen!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'beckon',
        line: 'Slide into the second row with me—far enough not to stress, close enough the prof clocks both our faces cleanly.',
        choices: [
          {
            label: 'Smart strategy—keeping eyes on you 👀',
            sprite: 'blush_peek',
            reply: 'Wait—eyes on the whiteboard first, THEN stare at me all break!',
            heartBurst: true,
          },
          {
            label: 'How many Presents till green again?',
            sprite: 'wink',
            reply: 'Just two consecutive classes! Easy work when we lock in side by side.',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'excited',
        line: 'WAIT—look at the attendance portal update! That double-weight session just pushed you cleanly over 75%!!',
        choices: [
          {
            label: 'WE DID IT!! Comeback complete 🎉',
            sprite: 'starry',
            reply: 'BOOM!! Olive ring restored! Told you we’d pull this back together fast!',
            heartBurst: true,
          },
          {
            label: 'High-five—okay now coffee’s on you ☕',
            sprite: 'smile',
            reply: 'Happily buying! Best turnaround of the semester right there, {name}!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'kiss',
        line: 'Buffer safe, heartbeat calmer, zero W-grade worries left. Promise no dipping under 75% again without warning me first?',
        choices: [
          {
            label: 'Promise—always checking in with you ♥',
            sprite: 'heart',
            reply: 'Good! Protecting every target together all the way till finals~',
            heartBurst: true,
          },
          {
            label: 'Unless you ditch with me safely 😏',
            sprite: 'kiss',
            reply: 'Only after What-If turns green, troublemaker~ Deal! 💋',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'starry',
    closingLine: '74.8% to comfortably safe—nobody pulls off clutch comebacks smoother than us, {name}.',
  },

  {
    id: 'boy_ep_4_midnight_chai',
    companionId: 'boy',
    unlockLevel: 5,
    xpReward: 25,
    title: 'Midnight Chai Wager',
    subtitle: 'Night-campus breeze, clinking cups, cheeky dare',
    teaser: 'After clearing the whole day, he spots you at the midnight chai stall and raises a bet...',
    coverSprite: 'wink',
    turns: [
      {
        sprite: 'smirk',
        line: 'Spotted you out here at the night chai counter, {name}. Care to put a cheeky wager on who keeps the longest clean streak till weekend?',
        choices: [
          {
            label: 'You’re losing—name your stake 😏',
            sprite: 'wink',
            reply: 'Big talk! Loser buys cold coffee + confesses one secret they’ve kept since week one.',
            heartBurst: true,
          },
          {
            label: 'Just passing by for midnight samosas!',
            sprite: 'excited',
            reply: 'Grabbing two plates right now—still making that streak bet official though!',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'blush_peek',
        line: 'Wait, real talk between sips—if I accidentally lost on Friday... would you actually want to hear what secret I’ve been holding back?',
        choices: [
          {
            label: 'Tell me right now—no waiting till Friday ♥',
            sprite: 'shy',
            reply: 'Whoa—putting me on the spot under streetlamps?! Okay... half my notes are literally reminders about you 👉👈',
            heartBurst: true,
          },
          {
            label: 'Earn that win first, smooth talker 😉',
            sprite: 'smirk',
            reply: 'Challenge accepted! Zero missed slots from me all week—watch closely!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'sleepy',
        line: 'Breeze cooled way down after midnight, {name}. Glad you stepped out instead of stressing solo in your room?',
        choices: [
          {
            label: 'Best midnight reset ever ♥',
            sprite: 'heart',
            reply: 'Anytime your brain gets noisy at night, ping me—chai stall’s always open.',
            heartBurst: true,
          },
          {
            label: 'Walking back together before 1 AM?',
            sprite: 'walk',
            reply: 'Walking slowly all the way to your gate—no rush tonight.',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'kiss',
        line: 'Streak wager active, chai finished, moon high above campus. Ready to lock tomorrow’s 8 AM together, {name}?',
        choices: [
          {
            label: 'See you at 8 AM sharp, sleepyhead~ 💋',
            sprite: 'kiss',
            reply: 'Mwah~ Setting three alarms so I’m waiting first! Sweet dreams!',
            heartBurst: true,
          },
          {
            label: 'Goodnight, favorite classmate ♥',
            sprite: 'starry',
            reply: 'Goodnight, {name}—best night check-in all term!',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'heart',
    closingLine: 'Midnight chai tastes twice as good when the bet has {name} smiling across from me.',
  },

  {
    id: 'boy_ep_5_library_table',
    companionId: 'boy',
    unlockLevel: 7,
    xpReward: 25,
    title: 'Pre-Exam Library Table',
    subtitle: 'Silent reading room, shared earbuds, quiet reassurance',
    teaser: 'Exam prep crunch fades fast when he slides an extra earbud across the table...',
    coverSprite: 'smile',
    turns: [
      {
        sprite: 'smile',
        line: 'Found the last sunny table in the quiet wing, {name}. Kept a spot clean, plugged in snacks, and brought spare highlighters.',
        choices: [
          {
            label: 'Literally lifesaver behavior ♥',
            sprite: 'heart',
            reply: 'Anything so {name} sails straight into Mid-Sems stress-free~',
            heartBurst: true,
          },
          {
            label: 'Zero attendance anxiety helps loads too!',
            sprite: 'wink',
            reply: 'Safe 75%+ buffers look SO peaceful right before exams, right?',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'beckon',
        line: 'Offering one lo-fi earbud across the desk—want half my playlist while we knock out Unit 3 together?',
        choices: [
          {
            label: 'Plugged in—wait, good music taste 👀',
            sprite: 'shy',
            reply: 'Built half this playlist thinking you’d like it... glad you noticed 👉👈',
            heartBurst: true,
          },
          {
            label: 'Quiz each other every 25 minutes!',
            sprite: 'excited',
            reply: 'Pomodoro partner mode ON! Loser buys cold brew tomorrow morning.',
            heartBurst: false,
          },
        ],
      },
      {
        sprite: 'blush_peek',
        line: 'Paused reading for half a second and caught you smiling over your notes, {name}. What’s making exam prep look fun all of a sudden?',
        choices: [
          {
            label: 'Doing this with you honestly ♥',
            sprite: 'blush_peek',
            reply: 'Okay... quiet library rule prevents me from cheering loudly, so take this shy grin instead!',
            heartBurst: true,
          },
          {
            label: 'Finally understood the hardest topic! ✨',
            sprite: 'starry',
            reply: 'Knew you’d crush it!! Nothing stops {name} once you lock in!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'heart',
        line: 'Library closing bell ringing cleanly, notebooks packed. Ready to walk into tomorrow’s paper knowing we gave it our best?',
        choices: [
          {
            label: 'Totally ready—meet me after the exam! ✨',
            sprite: 'kiss',
            reply: 'Waiting at the main steps with iced coffee and zero stress, {name}~ 💋',
            heartBurst: true,
          },
          {
            label: 'Locked in from roll call to finals ♥',
            sprite: 'starry',
            reply: 'Always your biggest fan in the building!',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'heart',
    closingLine: 'Even silent exam prep turns into a favorite campus memory when you share the table, {name}.',
  },

  {
    id: 'boy_ep_6_final_bell',
    companionId: 'boy',
    unlockLevel: 9,
    xpReward: 25,
    title: 'Final Bell Walk Home',
    subtitle: 'Golden campus lane, clean slate, next-term vow',
    teaser: 'Every lecture logged, every hurdle cleared—walking down the sunlit avenue one last time...',
    coverSprite: 'starry',
    turns: [
      {
        sprite: 'excited',
        line: 'That’s a wrap on the whole semester, {name}!! Zero attendance panic, every single target cleared—we actually pulled off the dream run!',
        choices: [
          {
            label: 'Couldn’t have made it without my seatmate ♥',
            sprite: 'shy',
            reply: 'Hey... saying that while we walk out the main gate hits straight in the chest, {name}.',
            heartBurst: true,
          },
          {
            label: 'Look how high our Bond Level climbed ✨',
            sprite: 'starry',
            reply: 'All the way to endgame! Who knew an 8 AM tracker would turn into this?',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'smile',
        line: 'Sun setting right behind the engineering block right now. Looking back from day one—what’s staying with you longest from this term?',
        choices: [
          {
            label: 'Every late-night check-in and coffee walk ♥',
            sprite: 'blush_peek',
            reply: 'Same here... hands down the easiest answer of my whole college year.',
            heartBurst: true,
          },
          {
            label: 'Outsmarting 75% like legends 😏',
            sprite: 'smirk',
            reply: 'Hall-of-fame strategy and spotless execution every single week!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'beckon',
        line: 'Wait before we split toward the gates, {name}... when the new semester timetable drops next month, who gets the seat next to yours?',
        choices: [
          {
            label: 'Only ever saving it for you ♥',
            sprite: 'kiss',
            reply: 'Holding you to every single seat, coffee break, and midnight chat next term~ 💋',
            heartBurst: true,
          },
          {
            label: 'Day one iced coffee at 7:55 AM! ☕',
            sprite: 'wink',
            reply: 'Two cups waiting at the steps—never breaking our tradition!',
            heartBurst: true,
          },
        ],
      },
      {
        sprite: 'heart',
        line: 'End of the road for this semester, start of something even sweeter next term. Ready to lock in our closing sign-off, {name}?',
        choices: [
          {
            label: 'Officially unforgettable ♥✨',
            sprite: 'heart',
            reply: 'Thank you for every tap, every laugh, and every win—always right here in your corner ♥',
            heartBurst: true,
          },
          {
            label: 'See you next semester, partner~',
            sprite: 'starry',
            reply: 'Zero distance even over break—tap anytime and I’m right back!',
            heartBurst: true,
          },
        ],
      },
    ],
    closingSprite: 'heart',
    closingLine: 'Clean record, golden sunset, and my favorite classmate smiling beside me—best semester ever, {name} ♥',
  },
];

export function getEpisodesForCompanion(companionId = 'girl') {
  return companionId === 'boy' ? BOY_EPISODES : GIRL_EPISODES;
}
