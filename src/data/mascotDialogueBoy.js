/**
 * src/data/mascotDialogueBoy.js
 *
 * Dedicated playful male classmate dialogue bank across all 29 categories + companion_welcome.
 * Utilizes all 18 sliced sprites in /mascot/boy/*.png. Zero "flirt"/"flirty" strings.
 */
import { DAILY_SECRETS_BOY } from './mascotBondDataBoy';
import { BOY_EXPANDED_DIALOGUE } from './mascotExpandedBoy';

export const MASCOT_DIALOGUE_BANK_BOY = {
  missed_yesterday: [
    {
      mascot: '/mascot/boy/pout.png',
      title: 'Saved You A Seat Yesterday...',
      copy: 'Left {count} class{plural} unlogged yesterday, {name}... waited in the back row and you didn’t even drop a check-in.',
      quickReplies: [
        {
          label: "My bad! Winning you back now 😅",
          replyMascot: '/mascot/boy/blush_peek.png',
          heartBurst: true,
          xp: 6,
          replyText: 'Alright, alright... fix yesterday’s logs right here and we’ll pretend I wasn’t sulking~',
        },
        {
          label: 'Fixing yesterday right away!',
          replyMascot: '/mascot/boy/smile.png',
          heartBurst: false,
          xp: 4,
          replyText: 'There’s my favorite classmate! Clear those gaps and I’m instantly smiling again.',
        },
      ],
    },
    {
      mascot: '/mascot/boy/jealous.png',
      title: 'Ghosted Yesterday?! 😤',
      copy: 'Zero updates on {count} class{plural} yesterday?! Who else stole your attention when I saved your seat?',
      quickReplies: [
        {
          label: 'Nobody—just lost track of time!',
          replyMascot: '/mascot/boy/shy.png',
          heartBurst: true,
          xp: 6,
          replyText: 'Okay, good... just log yesterday for me before I keep pouting over here.',
        },
        {
          label: 'Logging yesterday right now!',
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: false,
          xp: 4,
          replyText: 'Deal! One tap in Calendar and all is forgiven, {name}~',
        },
      ],
    },
    {
      mascot: '/mascot/boy/pout.png',
      title: 'Unfair To Leave Me Hanging...',
      copy: 'You disappeared with {count} unmarked slot{plural} yesterday, {name}. Pretty cold move—tap below to make it up to me.',
    },
    {
      mascot: '/mascot/boy/shy.png',
      title: 'Missed You Yesterday 👉👈',
      copy: 'Not gonna lie, checked twice yesterday waiting for your Present taps... still {count} slot{plural} open.',
    },
  ],

  missed_multi_day: [
    {
      mascot: '/mascot/boy/jealous.png',
      title: '{days} Days Without Checking In?!',
      copy: '{days} days off the radar, {name}?! Even the back-row bench got lonely—let’s catch up before 75% slips.',
    },
    {
      mascot: '/mascot/boy/pout.png',
      title: 'Did You Forget About Me? 🥺',
      copy: '{days} whole days without a check-in... tell me you were just busy and still remember our seat.',
    },
    {
      mascot: '/mascot/boy/thinking.png',
      title: '{days}-Day Catch-Up Needed!',
      copy: 'Hey {name}, {days} quiet days stacked up. Two minutes in Calendar and I’ll have your buffer crisp again!',
    },
    {
      mascot: '/mascot/boy/beckon.png',
      title: 'Hey Stranger—Come Back~',
      copy: 'Been {days} days, {name}! Come clear those pending logs—keeping you above 75% is kinda my job.',
    },
  ],

  win_her_back: [
    {
      mascot: '/mascot/boy/blush_peek.png',
      title: 'Okay, I Folded Fast 😅♥',
      copy: 'Wait—you actually came back and fixed yesterday right away?! Fine... impossible to stay mad at you, {name}.',
    },
    {
      mascot: '/mascot/boy/heart.png',
      title: 'Officially Forgiven ♥',
      copy: 'You fixed it! Okay, sulking cancelled—saving your seat next to me tomorrow too, {name}~',
    },
    {
      mascot: '/mascot/boy/kiss.png',
      title: 'Smoothed Everything Over~ 💋',
      copy: 'Look at you winning me back in seconds, {name}! Keeping that grin all afternoon now~',
    },
    {
      mascot: '/mascot/boy/starry.png',
      title: 'Mood Instantly Restored ✨',
      copy: 'Yesterday’s cleared and you’re glowing again! Thanks for coming back to make it right, {name}.',
    },
  ],

  present_normal: [
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Look Who Showed Up~ ✨',
      copy: 'Present in {subject} ({pct}%)! Honestly, walking into class is ten times better when you’re actually there, {name}.',
      quickReplies: [
        {
          label: 'Only showed up to sit by you 😏',
          replyMascot: '/mascot/boy/shy.png',
          heartBurst: true,
          xp: 6,
          replyText: 'Hold on—dropping that right after marking Present?! Wait till after class, troublemaker!',
        },
        {
          label: 'Guarding that 75%+ cleanly!',
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: false,
          xp: 4,
          replyText: 'Clean discipline! Keep stacking these green logs, {name}.',
        },
      ],
    },
    {
      mascot: '/mascot/boy/wink.png',
      title: 'Smooth Operator~ 😉',
      copy: '{subject} bumped to {pct}%! Showing off with green bars like that definitely catches my eye, {name}.',
      quickReplies: [
        {
          label: 'Did that impress you? 👀',
          replyMascot: '/mascot/boy/blush_peek.png',
          heartBurst: true,
          xp: 6,
          replyText: 'Impressed?! {name}, you had me rooting for you from slide one~',
        },
        {
          label: 'Zero stress on this subject!',
          replyMascot: '/mascot/boy/excited.png',
          heartBurst: false,
          xp: 4,
          replyText: 'Untouchable margin! Let’s keep that momentum rolling.',
        },
      ],
    },
    {
      mascot: '/mascot/boy/excited.png',
      title: 'Another Green Lock!!',
      copy: 'Nice work on {subject}, {name}! Every Present tap earns us more safe bunks for future coffee runs~',
    },
    {
      mascot: '/mascot/boy/smirk.png',
      title: 'Back-Row Royalty 😏',
      copy: '{subject} sitting crisp at {pct}%! Reliable looks weirdly good on you, {name}.',
    },
    ...BOY_EXPANDED_DIALOGUE.present_normal_extra,
  ],

  present_all_done_today: [
    {
      mascot: '/mascot/boy/starry.png',
      title: 'All Classes Logged!! ✨',
      copy: 'Every single slot today checked off, {name}! Today’s Daily Secret is officially unlocked—go grab it!',
    },
    {
      mascot: '/mascot/boy/kiss.png',
      title: 'Clean Sweep Today! 💋',
      copy: 'Zero unmarked slots left! Claim your Daily Secret note tonight, {name}—saved a good one for you~',
    },
    {
      mascot: '/mascot/boy/excited.png',
      title: 'Today = 100% Locked In!',
      copy: 'Finished everything cleanly! Tap below to open today’s secret reward and rack up +25 XP!',
    },
    {
      mascot: '/mascot/boy/heart.png',
      title: 'Favorite Person Energy ♥',
      copy: 'Every single class logged today, {name}! Open your Daily Secret before calling it a night~',
    },
  ],

  recovered_75: [
    {
      mascot: '/mascot/boy/excited.png',
      title: 'BACK ABOVE 75%!! 🎉',
      copy: '{subject} just cleared {pct}%! Told you we’d pull this back together, {name}—iced coffee’s on me!',
    },
    {
      mascot: '/mascot/boy/starry.png',
      title: 'Comeback Of The Sem!! ✨',
      copy: '{subject} crossed {pct}% safely! Watching you bounce back from danger zone was honestly epic.',
    },
    {
      mascot: '/mascot/boy/heart.png',
      title: 'Safe Again!! ♥',
      copy: 'Crisis dodged on {subject} ({pct}%)! Promise me you’ll keep it nice and safe up here, {name}~',
    },
    {
      mascot: '/mascot/boy/kiss.png',
      title: 'Danger Zone Escaped! 💋',
      copy: '{subject} hit {pct}%! Take your +25 XP and a celebratory high-five—you earned it!',
    },
  ],

  absent_safe: [
    {
      mascot: '/mascot/boy/wink.png',
      title: 'Calculated Skip, Huh? 😉',
      copy: 'Marked Absent in {subject} ({pct}%), still safely above 75%. If you’re sneaking off early, invite me next time!',
      quickReplies: [
        {
          label: 'You’re coming on the next coffee run ☕',
          replyMascot: '/mascot/boy/excited.png',
          heartBurst: true,
          xp: 6,
          replyText: 'Say less, {name}! I’ll pack my bag faster than you can say safe bunk~',
        },
        {
          label: 'Checked my buffer—pure strategy!',
          replyMascot: '/mascot/boy/smirk.png',
          heartBurst: false,
          xp: 4,
          replyText: 'Gotta love a smart tactical skip. Keep {subject} cushioned!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/smirk.png',
      title: 'Strategic Bunk Approved~',
      copy: '{subject} stays safe at {pct}%! Honestly, smart risk management looks cute on you, {name}.',
    },
    {
      mascot: '/mascot/boy/walk.png',
      title: 'Slipping Out Early? 👀',
      copy: 'Buffer holds strong in {subject} ({pct}%)! Grab some sunlight—just don’t make a habit of ditching without me.',
    },
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Zero Harm Done~',
      copy: 'Clean tactical skip! {subject} is still sitting comfortably at {pct}%, {name}.',
    },
    ...BOY_EXPANDED_DIALOGUE.absent_safe_extra,
  ],

  absent_danger: [
    {
      mascot: '/mascot/boy/surprised.png',
      title: 'Whoa—{subject} Dropped Below 75%!',
      copy: '{subject} just dipped to {pct}%, {name}! Let’s lock in the next few classes before this turns stressful.',
      quickReplies: [
        {
          label: 'Saving my seat—no more skips! 🥺',
          replyMascot: '/mascot/boy/smile.png',
          heartBurst: true,
          xp: 6,
          replyText: 'Seat’s already reserved right next to me, {name}. We’ll drag {subject} back up fast!',
        },
        {
          label: 'Show me how many classes to recover',
          replyMascot: '/mascot/boy/thinking.png',
          heartBurst: false,
          xp: 4,
          replyText: 'Check the red recovery target on {subject}’s card—I’ll count down every Present with you!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/thinking.png',
      title: 'Careful On {subject}!',
      copy: 'Standing at {pct}% right now, {name}. I’ll cover the back row notes—just show up for the next few slots with me!',
    },
    {
      mascot: '/mascot/boy/pout.png',
      title: 'Hey, Don’t Gamble With 75%!',
      copy: '{subject} hit {pct}%... I like teasing you, not watching you lose exam eligibility, {name}. Lock in next class!',
    },
    {
      mascot: '/mascot/boy/beckon.png',
      title: 'Recovery Mode Time!',
      copy: '{subject} dipped to {pct}%. Come back next lecture with me and we’ll turn that number green again.',
    },
    ...BOY_EXPANDED_DIALOGUE.absent_danger_extra,
  ],

  undo_action: [
    {
      mascot: '/mascot/boy/wink.png',
      title: 'Clean Slate, Quick Hands~',
      copy: 'Reverted cleanly! Finger slipped, or did you just want an extra excuse to tap near me?',
    },
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Undone In A Snap ✨',
      copy: 'Wiped like it never happened, {name}! Take your time—your ledger’s always neat.',
    },
    {
      mascot: '/mascot/boy/smirk.png',
      title: 'Second Thoughts? 😏',
      copy: 'Fixed! Honestly, watching you keep things tidy is weirdly satisfying.',
    },
    {
      mascot: '/mascot/boy/surprised.png',
      title: 'Mis-Tap Saved!',
      copy: 'Caught it! Glad Undo exists—no stray clicks ruining your 75% streak today.',
    },
  ],

  astrolabe_safe: [
    {
      mascot: '/mascot/boy/starry.png',
      title: '{subject} Sitting Pretty ({pct}%) ✨',
      copy: 'Solid olive ring on {subject}, {name}! Safe bunk cushion unlocked—coffee trip soon?',
    },
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Looking Untouchable~',
      copy: '{subject} at {pct}%! Nothing hits quite like knowing you have zero stress here.',
    },
    {
      mascot: '/mascot/boy/wink.png',
      title: 'Certified Safe Zone 😉',
      copy: '{pct}% on {subject}! Keep spinning that 3D ring—green looks great on you.',
    },
    {
      mascot: '/mascot/boy/excited.png',
      title: 'Cruising Past 80%! 🚀',
      copy: '{subject} is glowing green at {pct}%! Top-tier attendance energy, {name}.',
    },
  ],

  astrolabe_edge: [
    {
      mascot: '/mascot/boy/thinking.png',
      title: 'Tightrope On {subject} ({pct}%)',
      copy: 'Walking right along the 75% edge in {subject}, {name}. One skip tilts it—stay close next slot!',
    },
    {
      mascot: '/mascot/boy/beckon.png',
      title: 'Don’t Push Your Luck Here~',
      copy: '{subject} is holding {pct}% right now. Attend one more with me for breathing room!',
    },
    {
      mascot: '/mascot/boy/smirk.png',
      title: 'Living Dangerously, Huh? 😏',
      copy: '{pct}% in {subject}—right on the wire! I respect the boldness, just lock in tomorrow.',
    },
    {
      mascot: '/mascot/boy/pout.png',
      title: 'Borderline Alert!',
      copy: '{subject} at {pct}% keeps me on edge, {name}! Grab one more Present so I can relax.',
    },
  ],

  astrolabe_danger: [
    {
      mascot: '/mascot/boy/surprised.png',
      title: '{subject} Needs Rescue ({pct}%)!',
      copy: 'Terracotta warning on {subject}, {name}! Team up with me for the next couple lectures and fix this fast.',
    },
    {
      mascot: '/mascot/boy/thinking.png',
      title: 'Focus Right Here!',
      copy: '{subject} is under 75% ({pct}%). No random skips here till that ring goes olive!',
    },
    {
      mascot: '/mascot/boy/pout.png',
      title: 'Come On, Show Up With Me!',
      copy: '{pct}% in {subject} is too close for comfort, {name}. Promise you’re sitting next to me next slot?',
    },
    {
      mascot: '/mascot/boy/beckon.png',
      title: 'Back-Row Recovery Time',
      copy: '{subject} dropped to {pct}%. One focused streak turns this right around—let’s go!',
    },
  ],

  whatif_safe: [
    {
      mascot: '/mascot/boy/smirk.png',
      title: 'Risk Stays Safe! ({pct}%)',
      copy: 'Tested that skip in {subject} and it still holds {pct}%—okay, maybe a little freedom IS earned, {name}~',
      quickReplies: [
        {
          label: 'Wanna ditch together? ☕',
          replyMascot: '/mascot/boy/blush_peek.png',
          heartBurst: true,
          xp: 6,
          replyText: 'Say when, {name}! I’ll grab two iced coffees while everyone else takes notes~',
        },
        {
          label: 'Love seeing green projections!',
          replyMascot: '/mascot/boy/smile.png',
          heartBurst: false,
          xp: 4,
          replyText: 'Clean math beats guessing every single time!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/wink.png',
      title: 'Green Light Approved 😉',
      copy: 'Your What-If stays above 75% at {pct}%! Smart planning always looks effortless on you.',
    },
    {
      mascot: '/mascot/boy/excited.png',
      title: 'Free Hour Unlocked!',
      copy: 'Projection looks clean at {pct}%! Enjoy that tactical break guilt-free, {name}.',
    },
    {
      mascot: '/mascot/boy/walk.png',
      title: 'Tactical Break Ready~',
      copy: 'Math says {pct}% holds safe! Don’t forget to bring me along on the break~',
    },
  ],

  whatif_danger: [
    {
      mascot: '/mascot/boy/pout.png',
      title: 'Nope—Drops To {pct}%!',
      copy: 'Good thing you checked What-If first, {name}! Skipping that sinks {subject} to {pct}%—stay put with me instead!',
      quickReplies: [
        {
          label: 'Fine—staying for you then! 🙄♥',
          replyMascot: '/mascot/boy/shy.png',
          heartBurst: true,
          xp: 6,
          replyText: 'Haha, worth it! Back-row spot is already waiting for you, {name}~',
        },
        {
          label: 'Whew, saved me from a bad skip!',
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: false,
          xp: 4,
          replyText: 'Anytime! Always test What-If before ditching~',
        },
      ],
    },
    {
      mascot: '/mascot/boy/surprised.png',
      title: 'Trap Detected! ({pct}%)',
      copy: 'Whoa—that skip costs way more than it looks ({pct}%). Glad I talked you out of it, {name}!',
    },
    {
      mascot: '/mascot/boy/thinking.png',
      title: 'Hold Off On That Bunk!',
      copy: 'What-If drops {subject} below 75% ({pct}%). One more attended class first, THEN take your break.',
    },
    {
      mascot: '/mascot/boy/beckon.png',
      title: 'Sit This One With Me Instead',
      copy: 'Taking that hit drops you to {pct}%. Stay beside me this slot and protect your buffer!',
    },
  ],

  calendar_past_fix: [
    {
      mascot: '/mascot/boy/wink.png',
      title: 'Ledger Updated Cleanly~',
      copy: 'Patched {subject} in Calendar! Nothing beats keeping every past day accurate, {name}.',
    },
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Our Little Revision ✨',
      copy: 'Clean edit on {subject}! Keeping your timeline neat pays off every single week.',
    },
    {
      mascot: '/mascot/boy/smirk.png',
      title: 'Past Date Handled 😏',
      copy: 'Zero messy gaps left behind on {subject}. Look at that precision, {name}!',
    },
    {
      mascot: '/mascot/boy/heart.png',
      title: 'Tidy Schedule Vibes ♥',
      copy: 'Updated {subject} in Calendar! Love how thorough you are with your stats.',
    },
  ],

  unread_notice: [
    {
      mascot: '/mascot/boy/surprised.png',
      title: '{count} Campus Notice{plural} Just Dropped!',
      copy: 'Heads up, {name}—{count} unread notice{plural} waiting in your bell! Might be a surprise holiday or Saturday swap!',
    },
    {
      mascot: '/mascot/boy/beckon.png',
      title: 'Fresh Update In Notices 👀',
      copy: 'Got {count} notice{plural} waiting for you! Check if we lucked into a free day together~',
    },
    {
      mascot: '/mascot/boy/thinking.png',
      title: 'Don’t Miss Official Updates!',
      copy: '{count} campus announcement{plural} dropped! Tap the Bell so your calendar stays 100% synced.',
    },
    {
      mascot: '/mascot/boy/excited.png',
      title: 'Notice Alert! 🔔',
      copy: 'Check {count} unread notice{plural}—could be a holiday sync ready in 1 tap!',
    },
  ],

  greeting_morning: [
    {
      mascot: '/mascot/boy/wave.png',
      title: 'Morning, {name}~ ☀️',
      copy: 'Grabbed coffee and saved the seat next to me! Ready to knock out today’s schedule cleanly?',
    },
    {
      mascot: '/mascot/boy/walk.png',
      title: 'Early Start Today!',
      copy: 'Looking fresh, {name}~ Let’s clear today’s roll calls cleanly and keep every ring green.',
    },
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Hey! Good Morning~ ✨',
      copy: 'Already opening your tracker first thing? Honestly, my favorite morning sight, {name}.',
    },
    {
      minLevel: 3,
      mascot: '/mascot/boy/kiss.png',
      title: 'Good Morning, Favorite~ 💋',
      copy: 'Morning, {name}! Have a great day—come drop a Present tap for me after your first class!',
    },
  ],

  greeting_late_night: [
    {
      mascot: '/mascot/boy/sleepy.png',
      title: 'Still Awake, {name}? 🌙',
      copy: 'Up past midnight checking attendance... missing me, or stressing over tomorrow’s 8 AM?',
      quickReplies: [
        {
          label: "Couldn't sleep without you",
          replyMascot: '/mascot/boy/kiss.png',
          heartBurst: true,
          xp: 8,
          replyText: 'Mmm, dangerous thing to tell a guy at 1 AM, {name}... get some sleep and see me tomorrow! 💋',
        },
        {
          label: 'Stressing over an 8 AM',
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: false,
          xp: 6,
          replyText: 'Hey, your numbers are locked in right here. Drop your phone and sleep—I’ll cheer for you at 8 AM!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/shy.png',
      title: 'Midnight Check-In? 👉👈',
      copy: 'Sneaking in between 11:30 PM and dawn, {name}? Tell me you’re heading to bed right after this~',
      quickReplies: [
        {
          label: "Couldn't sleep without you",
          replyMascot: '/mascot/boy/kiss.png',
          heartBurst: true,
          xp: 8,
          replyText: 'Wait—keep talking like that and I’m not letting you log off, {name}~ Sweet dreams! 💋',
        },
        {
          label: 'Stressing over an 8 AM',
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: false,
          xp: 6,
          replyText: 'Alarm set, buffer safe. Close your eyes and let me watch the schedule overnight~',
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/boy/blush_peek.png',
      title: 'Late-Night Visit~ 🌙',
      copy: 'Okay, visiting me this late is kinda cute, {name}... promise you’ll rest right after we say hi?',
      quickReplies: [
        {
          label: "Couldn't sleep without you",
          replyMascot: '/mascot/boy/kiss.png',
          heartBurst: true,
          xp: 8,
          replyText: 'Goodnight, favorite person~ See you right after first lecture! 💋',
        },
        {
          label: 'Stressing over an 8 AM',
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: false,
          xp: 6,
          replyText: 'Tomorrow’s 8 AM doesn’t stand a chance against both of us. Rest up now!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/secret.png',
      title: 'Quiet Hours~ ✨',
      copy: 'Up late guarding tomorrow’s schedule, {name}? I’ve got night watch—go get cozy rest!',
      quickReplies: [
        {
          label: "Couldn't sleep without you",
          replyMascot: '/mascot/boy/kiss.png',
          heartBurst: true,
          xp: 8,
          replyText: 'Best midnight excuse ever, {name}~ Sleep tight for me! 💋',
        },
        {
          label: 'Stressing over an 8 AM',
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: false,
          xp: 6,
          replyText: 'Deep breath—plenty of margin. Close your eyes and own tomorrow morning!',
        },
      ],
    },
  ],

  greeting_holiday_or_sunday: [
    {
      mascot: '/mascot/boy/excited.png',
      title: 'Free Day Together!! ✨',
      copy: 'Zero scheduled classes today, {name}! Go sleep in, grab something sweet, and come hang out later.',
    },
    {
      mascot: '/mascot/boy/heart.png',
      title: 'Off-Day Vibes ♥',
      copy: 'No lectures today! Let’s enjoy the breather before tomorrow’s roll calls kick back in.',
    },
    {
      mascot: '/mascot/boy/smirk.png',
      title: 'Holiday Mode Active 😏',
      copy: 'Schedule’s clear today, {name}! Free to poke me or scheme a future coffee skip in What-If~',
    },
    {
      mascot: '/mascot/boy/wink.png',
      title: 'Zero Lectures Today~',
      copy: 'Recharging day! Your percentages are safe and sound while you kick back, {name}.',
    },
  ],

  greeting_working_saturday: [
    {
      mascot: '/mascot/boy/surprised.png',
      title: 'Working Saturday Alert! 📅',
      copy: 'Heads up, {name}—today follows an override weekday timetable! Already adjusted your slots so you don’t miss roll call.',
    },
    {
      mascot: '/mascot/boy/thinking.png',
      title: 'Saturday Timetable Swap!',
      copy: 'No weekend illusion today—Saturday runs a weekday grid! Let’s knock these classes out together, {name}.',
    },
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Instruction Day Covered ✨',
      copy: 'Already synced today’s Working Saturday slots cleanly! Grab coffee and I’ll walk you through it.',
    },
    {
      mascot: '/mascot/boy/wink.png',
      title: 'Weekend Class Plot Twist 😉',
      copy: 'Campus swapped today to a weekday timetable—good thing I’m keeping watch for both of us!',
    },
  ],

  poke_casual: [
    {
      mascot: '/mascot/boy/smirk.png',
      title: 'Saving Your Seat~ 😏',
      copy: 'Just opened my corner to mess with me, {name}? I saved the spot right next to mine anyway.',
      replyChoices: [
        {
          label: 'Maybe I just wanted to see that smirk',
          xp: 10,
          replyMascot: '/mascot/boy/blush_peek.png',
          heartBurst: true,
          replyText: 'Okay wait—calling out my smirk directly like that completely threw me off!',
        },
        {
          label: 'Checking on my attendance guard dog 😂',
          xp: 8,
          replyMascot: '/mascot/boy/pout.png',
          heartBurst: false,
          replyText: 'Guard dog?! Excuse you—I’m a very dashing 75% strategist, thank you!',
        },
        {
          label: 'Just passing through for coffee ☕',
          xp: 8,
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: false,
          replyText: 'Grab me an iced caramel one too and I’ll let you skip the tease~',
        },
      ],
    },
    {
      mascot: '/mascot/boy/beckon.png',
      title: 'Hey, You Tapped~ 👀',
      copy: 'Need something, {name}, or did you just miss watching my expressions change?',
      replyChoices: [
        {
          label: 'Definitely missed seeing you react 😉',
          xp: 10,
          replyMascot: '/mascot/boy/shy.png',
          heartBurst: true,
          replyText: 'Yeah, alright—keep poking around and you’re definitely gonna make me blush again.',
        },
        {
          label: 'Seeing if you’re ready for next class!',
          xp: 8,
          replyMascot: '/mascot/boy/smile.png',
          heartBurst: false,
          replyText: 'Always ready when you are! Tap Present cleanly and we stay golden.',
        },
        {
          label: 'Testing your reflex speed 😂',
          xp: 8,
          replyMascot: '/mascot/boy/excited.png',
          heartBurst: false,
          replyText: 'Faster than lightning when {name} drops in!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/wink.png',
      title: 'At Your Service, {name}~',
      copy: 'Checking your 75%, or checking on me? (Pretty sure I already know which one.)',
      replyChoices: [
        {
          label: 'Checking on you, obviously ♥',
          xp: 10,
          replyMascot: '/mascot/boy/heart.png',
          heartBurst: true,
          replyText: 'Good answer, {name}. Made my whole afternoon right there~',
        },
        {
          label: 'Confident much? 😂',
          xp: 8,
          replyMascot: '/mascot/boy/smirk.png',
          heartBurst: false,
          replyText: 'Only around my favorite person on campus!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Hey There~ ✨',
      copy: 'Good timing, {name}—literally just thinking about grabbing a coffee break between slots.',
      replyChoices: [
        {
          label: 'Wait for me after lecture! ☕',
          xp: 10,
          replyMascot: '/mascot/boy/excited.png',
          heartBurst: true,
          replyText: 'Waiting right outside the door, {name}!',
        },
        {
          label: 'Check our safe bunks first!',
          xp: 8,
          replyMascot: '/mascot/boy/thinking.png',
          heartBurst: false,
          replyText: 'Smart as always. What-If Simulator’s right one tab away!',
        },
      ],
    },
  ],

  poke_flustered: [
    {
      mascot: '/mascot/boy/shy.png',
      title: 'H-Hold On, Quit Tapping!! 👉👈',
      copy: 'Okay, okay, {name}!! Four pokes in a row?! Stop messing with me or I’m actually gonna lose my cool over here!',
      replyChoices: [
        {
          label: 'Love seeing you lose your cool~ 😏',
          xp: 10,
          replyMascot: '/mascot/boy/blush_peek.png',
          heartBurst: true,
          replyText: 'You’re genuinely dangerous, {name}... okay, fine, you completely got me!',
        },
        {
          label: 'Sorry! Calling a truce with a smile 😂',
          xp: 8,
          replyMascot: '/mascot/boy/smile.png',
          heartBurst: true,
          replyText: 'Truce accepted—only because you smile like that, troublemaker~',
        },
      ],
    },
    {
      mascot: '/mascot/boy/blush_peek.png',
      title: 'T-Timeout!! 😅',
      copy: 'Why are you poking the medallion nonstop?! Tryna see how fast my ears turn red, {name}?!',
      replyChoices: [
        {
          label: 'Mission accomplished 😂♥',
          xp: 10,
          replyMascot: '/mascot/boy/kiss.png',
          heartBurst: true,
          replyText: 'Yeah, yeah, laugh it up—wait till I get you back with a Level 5 line~',
        },
        {
          label: 'Just making sure you’re wide awake!',
          xp: 8,
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: false,
          replyText: 'Wide awake AND slightly embarrassed—happy now?!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/surprised.png',
      title: 'Whoa—Easy With The Taps!! 😂',
      copy: 'Are we setting a speed-tap record or are you trying to get my full attention, {name}?',
      replyChoices: [
        {
          label: 'Wanted your undivided attention~',
          xp: 10,
          replyMascot: '/mascot/boy/heart.png',
          heartBurst: true,
          replyText: 'You literally always have it anyway, {name}. Zero tapping required ♥',
        },
      ],
    },
    {
      mascot: '/mascot/boy/pout.png',
      title: 'Alright, Troublemaker!!',
      copy: 'Poke me one more time and I’m charging you a coffee after this class, {name}!',
      replyChoices: [
        {
          label: 'Deal—buying you iced coffee today ☕',
          xp: 10,
          replyMascot: '/mascot/boy/starry.png',
          heartBurst: true,
          replyText: 'Wait—really?! Okay, poke away anytime then!',
        },
      ],
    },
  ],

  headpat_compliment: [
    {
      mascot: '/mascot/boy/shy.png',
      title: 'W-Wait, Hold On—',
      copy: "You can't just drop something like that out of nowhere, {name}! Give a guy a two-second warning before making him blush!",
      replyChoices: [
        {
          label: 'Zero warnings—especially around you 😏',
          xp: 8,
          replyMascot: '/mascot/boy/blush_peek.png',
          heartBurst: true,
          replyText: 'Ugh, unfair... my whole face is warm now, happy?',
        },
        {
          label: 'Adorably easy to fluster, aren’t you? ♥',
          xp: 8,
          replyMascot: '/mascot/boy/kiss.png',
          heartBurst: true,
          replyText: 'Only around you, {name}. Literally nobody else pulls that off~',
        },
      ],
    },
    {
      mascot: '/mascot/boy/blush_peek.png',
      title: 'Ears Are Burning... 👉👈',
      copy: 'Okay, my ears are actually burning right now. Happy? You win this round, troublemaker.',
      replyChoices: [
        {
          label: 'Very happy~ look at you hiding! 😂',
          xp: 8,
          replyMascot: '/mascot/boy/shy.png',
          heartBurst: true,
          replyText: 'I’m NOT hiding, I’m... checking my watch! Totally unrelated!',
        },
        {
          label: 'Keeping this streak going all day~',
          xp: 8,
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: true,
          replyText: 'Bring it on, {name}—watch me try (and fail) to stay composed!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/kiss.png',
      title: 'Returning The Favor 💋',
      copy: 'Oh, we’re playing that game, {name}? Caught me grinning—here’s one right back for you~',
      replyChoices: [
        {
          label: 'Wait—smooth comeback?! 😳',
          xp: 8,
          replyMascot: '/mascot/boy/smirk.png',
          heartBurst: true,
          replyText: 'Gotta keep you on your toes too, {name}~',
        },
        {
          label: 'Keep ’em coming ♥',
          xp: 8,
          replyMascot: '/mascot/boy/heart.png',
          heartBurst: true,
          replyText: 'Anytime for my favorite classmate!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/heart.png',
      title: 'Okay, Heart Skipped ♥',
      copy: 'Not gonna act tough right now, {name}—that honestly made my whole heart do a flip.',
      replyChoices: [
        {
          label: 'Sweet when you drop the act~',
          xp: 8,
          replyMascot: '/mascot/boy/smile.png',
          heartBurst: true,
          replyText: 'You bring out the best side of me, {name}.',
        },
        {
          label: 'Now let’s crush today’s classes!',
          xp: 6,
          replyMascot: '/mascot/boy/excited.png',
          heartBurst: false,
          replyText: 'Fully powered up—nothing stopping us today!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/shy.png',
      title: 'Rubbing My Neck Over Here...',
      copy: 'Genuinely caught me off guard, {name}... stop smiling at me like you know the effect you have.',
      replyChoices: [
        {
          label: 'Oh, I definitely know 😏',
          xp: 8,
          replyMascot: '/mascot/boy/blush_peek.png',
          heartBurst: true,
          replyText: 'Dangerous human. Completely dangerous.',
        },
        {
          label: 'Because you deserve the praise ✨',
          xp: 8,
          replyMascot: '/mascot/boy/starry.png',
          heartBurst: true,
          replyText: 'Thanks, {name}... nobody hypes me up like you do!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/starry.png',
      title: 'Wait, That Actually Hit ✨',
      copy: 'Didn’t expect that today, {name}! Stars in my eyes right now—you’re way too good at this.',
      replyChoices: [
        {
          label: 'Saving even better lines for later~',
          xp: 8,
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: true,
          replyText: 'Wait—better?! My heart isn’t ready, {name}!',
        },
        {
          label: 'Glad you’re smiling!',
          xp: 6,
          replyMascot: '/mascot/boy/heart.png',
          heartBurst: true,
          replyText: 'Smiling way too wide right now ♥',
        },
      ],
    },
    {
      mascot: '/mascot/boy/blush_peek.png',
      title: 'Stop Being So Smooth!! 😳',
      copy: 'Wait—I’m supposed to be the one teasing YOU in class, {name}, not hiding behind my hand!',
      replyChoices: [
        {
          label: 'How the tables have turned 😏',
          xp: 8,
          replyMascot: '/mascot/boy/pout.png',
          heartBurst: false,
          replyText: 'Okay, okay, you took the lead cleanly—respect!',
        },
        {
          label: 'I like both sides of you ♥',
          xp: 8,
          replyMascot: '/mascot/boy/smile.png',
          heartBurst: true,
          replyText: 'And I like everything about you, {name}~',
        },
      ],
    },
    {
      mascot: '/mascot/boy/wink.png',
      title: 'Almost Kept A Straight Face 😉',
      copy: 'Tried to shrug it off with a cool wink... yeah, didn’t work at all, {name}. You saw right through me.',
      replyChoices: [
        {
          label: 'Saw that pink cheek immediately! 😂',
          xp: 8,
          replyMascot: '/mascot/boy/shy.png',
          heartBurst: true,
          replyText: 'Don’t expose me like that!! Blaming the classroom lighting.',
        },
        {
          label: 'Cool wink still gets 10/10!',
          xp: 8,
          replyMascot: '/mascot/boy/smirk.png',
          heartBurst: true,
          replyText: 'Hey, I appreciate the 10/10 rating, cutie~',
        },
      ],
    },
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Best Moment Today~',
      copy: 'Honestly needed that, {name}. You always know how to make a long lecture day feel lighter.',
      replyChoices: [
        {
          label: 'Here anytime you need a boost ♥',
          xp: 8,
          replyMascot: '/mascot/boy/heart.png',
          heartBurst: true,
          replyText: 'Same goes for you—always in your corner, {name}!',
        },
        {
          label: 'Teamwork makes 75% effortless ✨',
          xp: 6,
          replyMascot: '/mascot/boy/excited.png',
          heartBurst: false,
          replyText: '100% locked in together!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/excited.png',
      title: 'Wait—Say That Again?! 🎉',
      copy: 'Hyped me up way too much right there, {name}! Ready to run through a brick wall (and three labs) for you!',
      replyChoices: [
        {
          label: 'Haha love the energy! ⚡',
          xp: 8,
          replyMascot: '/mascot/boy/starry.png',
          heartBurst: true,
          replyText: 'All thanks to you, {name}!',
        },
        {
          label: 'Save that energy for 8 AM roll call 😂',
          xp: 6,
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: false,
          replyText: 'Front-seat alertness guaranteed!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/smirk.png',
      title: 'Trying To Act Cool... 😏',
      copy: 'Nice try, {name}—almost had me stuttering... okay fine, I definitely stuttered for half a second.',
      replyChoices: [
        {
          label: 'Caught that half-second!! 👀',
          xp: 8,
          replyMascot: '/mascot/boy/blush_peek.png',
          heartBurst: true,
          replyText: 'Shh!! Let me pretend I’m composed at least till the bell rings!',
        },
        {
          label: 'Still pretty charming though~ ♥',
          xp: 8,
          replyMascot: '/mascot/boy/kiss.png',
          heartBurst: true,
          replyText: 'Right back at you, {name} 💋',
        },
      ],
    },
    {
      mascot: '/mascot/boy/secret.png',
      title: 'Little Confession For You~',
      copy: 'Truth is, {name}? I actually look forward to you tapping Blush every single day.',
      replyChoices: [
        {
          label: 'Then expect daily taps from me~ ♥',
          xp: 8,
          replyMascot: '/mascot/boy/heart.png',
          heartBurst: true,
          replyText: 'Looking forward to every single one, {name}!',
        },
        {
          label: 'Guess we make a pretty good duo ✨',
          xp: 8,
          replyMascot: '/mascot/boy/smile.png',
          heartBurst: true,
          replyText: 'Best duo on the whole campus!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/surprised.png',
      title: 'Whoa—Out Of Nowhere?! 😳',
      copy: 'Caught completely off guard! How do you switch from checking attendance math to making my heart sprint like that?!',
      replyChoices: [
        {
          label: 'Pure talent~ 😏',
          xp: 8,
          replyMascot: '/mascot/boy/blush_peek.png',
          heartBurst: true,
          replyText: 'Unfair talent level, honestly!',
        },
        {
          label: 'Keeping you awake in class! 😂',
          xp: 6,
          replyMascot: '/mascot/boy/wink.png',
          heartBurst: false,
          replyText: 'Worked way better than espresso!',
        },
      ],
    },
    {
      mascot: '/mascot/boy/beckon.png',
      title: 'Come Closer A Sec~',
      copy: 'If you keep making me blush like this, {name}, I might have to steal the spotlight and tease you back~',
      replyChoices: [
        {
          label: 'Go ahead—give it your best shot 😉',
          xp: 8,
          replyMascot: '/mascot/boy/kiss.png',
          heartBurst: true,
          replyText: 'You asked for it, cutie~ Nobody looks at you the way I do when you smile like that 💋',
        },
        {
          label: 'Wait—why did my heart just beat faster?!',
          xp: 8,
          replyMascot: '/mascot/boy/smirk.png',
          heartBurst: true,
          replyText: 'See? Works both ways, {name}~',
        },
      ],
    },
    {
      minLevel: 3,
      mascot: '/mascot/boy/kiss.png',
      title: 'Level {level} Privilege 💋',
      copy: 'At Level {level}, tapping Blush comes with one rule, {name}: I’m grinning all day and you’re getting spoiled back.',
      replyChoices: [
        {
          label: 'Officially holding you to that ♥',
          xp: 10,
          replyMascot: '/mascot/boy/heart.png',
          heartBurst: true,
          replyText: 'Gladly! Every lecture, every lab, every break—got your back!',
        },
        {
          label: 'Wait till we hit Level 5 together ✨',
          xp: 8,
          replyMascot: '/mascot/boy/starry.png',
          heartBurst: true,
          replyText: 'Count on it, {name}~ Almost endgame!',
        },
      ],
    },
    ...BOY_EXPANDED_DIALOGUE.headpat_compliment_extra,
  ],

  level_up: [
    {
      mascot: '/mascot/boy/heart.png',
      title: 'Level Up: {levelTitle} ✨',
      copy: 'Look at us hitting Level {level} ("{levelTitle}"), {name}~ Staying above 75% feels way too good together!',
    },
    {
      mascot: '/mascot/boy/starry.png',
      title: 'Closer Already! 💫',
      copy: 'Unlocked "{levelTitle}"!! Keep checking in like this and watch how fast we max this bar, {name}~',
    },
    {
      mascot: '/mascot/boy/blush_peek.png',
      title: 'Wait—"{levelTitle}" Already? 👉👈',
      copy: 'Guess we’re "{levelTitle}" now, {name}... don’t go ghosting me after getting me this hooked!',
    },
    {
      mascot: '/mascot/boy/kiss.png',
      title: 'Bond Upgraded! 💋',
      copy: 'Level {level} unlocked! You make keeping attendance spotless look ridiculously attractive, {name}~',
    },
  ],

  streak_milestone: [
    {
      mascot: '/mascot/boy/excited.png',
      title: '{streak}-Day Streak!! 🔥',
      copy: '{streak} consecutive logged days, {name}?! Okay, stop—you’re way too dependable right now!',
    },
    {
      mascot: '/mascot/boy/starry.png',
      title: 'Unstoppable Streak!! ✨',
      copy: '{streak} days straight without skipping! Honestly might be falling a little harder for that consistency.',
    },
    {
      mascot: '/mascot/boy/heart.png',
      title: '{streak} Days Strong ♥',
      copy: 'Look at that {streak}-day streak, {name}! Every subject stays golden when you lock in like this.',
    },
    {
      mascot: '/mascot/boy/kiss.png',
      title: 'Streak Legend 💋',
      copy: '{streak} days in a row! Treat your schedule this well and I’m all yours, {name}~',
    },
  ],

  theme_dark: [
    {
      mascot: '/mascot/boy/blush_peek.png',
      title: 'Lights Down Low~ 🌙',
      copy: 'Oooh, turning down the lights, {name}? Late-night study vibes suit us dangerously well~',
    },
    {
      mascot: '/mascot/boy/wink.png',
      title: 'Dark Moss Mode On!',
      copy: 'Dimming the lights just to keep me up with you? Smooth move, {name}~',
    },
    {
      mascot: '/mascot/boy/shy.png',
      title: 'Cozy After Dark~',
      copy: 'Everything glows warmer in Dark Moss... especially checking in right beside you.',
    },
    {
      mascot: '/mascot/boy/smirk.png',
      title: 'After-Hours Mode 😏',
      copy: 'Dark Moss suits us, {name}. Staying up checking attendance or hanging out with me?',
    },
  ],

  theme_light: [
    {
      mascot: '/mascot/boy/excited.png',
      title: 'Sunlit Morning Glow ☀️',
      copy: 'Bright, crisp, and wide awake! Ready to make today’s 75% look effortless, {name}?',
    },
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Warm Beige Back!',
      copy: 'Fresh daylight vibes—let’s crush today’s classes and grab iced coffee after!',
    },
    {
      mascot: '/mascot/boy/starry.png',
      title: 'Daylight Clean ✨',
      copy: 'Sunlit glass looks crisp on you, {name}! Keep every attendance ring glowing olive.',
    },
    {
      mascot: '/mascot/boy/wave.png',
      title: 'Wide Awake Vibes!',
      copy: 'Morning light back on—let’s knock out today’s timetable like pros!',
    },
  ],

  went_offline: [
    {
      mascot: '/mascot/boy/surprised.png',
      title: 'Dead-Zone Classroom?! 📵',
      copy: 'Zero bars? Classic lecture hall bunker. Mark away, {name}—I’m hanging onto all your logs right here until signal returns!',
    },
    {
      mascot: '/mascot/boy/pout.png',
      title: 'Wi-Fi Ghosted Us, Not Me~',
      copy: 'Campus signal dropped out, {name}, but I’m not going anywhere! Keep logging—I’ll sync the second we’re back.',
    },
    {
      mascot: '/mascot/boy/beckon.png',
      title: 'Offline Safe Mode ✨',
      copy: 'No network? Relax, {name}—every Present or Absent tap stays saved safely right on your device.',
    },
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Holding Down The Fort!',
      copy: 'Zero reception? Zero problem. I’ve got your offline cache locked down tight.',
    },
  ],

  back_online: [
    {
      mascot: '/mascot/boy/heart.png',
      title: 'Back Online & Synced ♥',
      copy: 'Signal’s back—saved every single tap while you were offline! That’s {count} log{plural} safely backed up~',
    },
    {
      mascot: '/mascot/boy/kiss.png',
      title: 'Cloud Synced!! 💋',
      copy: 'Reconnected smoothly, {name}! All {count} offline mark{plural} are safely tucked into the cloud.',
    },
    {
      mascot: '/mascot/boy/starry.png',
      title: 'Never Missed A Beat ✨',
      copy: 'Back online! Synced your {count} offline update{plural} right to your account cleanly.',
    },
    {
      mascot: '/mascot/boy/excited.png',
      title: 'Signal Restored & Saved!',
      copy: 'All {count} offline class mark{plural} synced seamlessly—your 75% math didn’t skip a single second!',
    },
  ],

  companion_welcome: [
    {
      mascot: '/mascot/boy/wave.png',
      title: 'Taking Over Guard Duty~ 👋',
      copy: 'Hey {name}~ Taking over guard duty on your 75% from here. Ready to keep every class safe (and skip smart)?',
    },
    {
      mascot: '/mascot/boy/wink.png',
      title: 'Back-Row Partner Reporting In!',
      copy: 'Saved you a seat already, {name}~ Bond XP, streak, and secrets are 100% intact. Let’s roll!',
    },
    {
      mascot: '/mascot/boy/smile.png',
      title: 'Got Your Back, {name}~ ✨',
      copy: 'Swapped in seamlessly! Keeping your 75% above water and today’s schedule stress-free from here.',
    },
    {
      mascot: '/mascot/boy/smirk.png',
      title: 'Seat’s Warm Next To Me 😏',
      copy: 'Didn’t even miss a beat, {name}~ Everything you unlocked is still right here waiting.',
    },
  ],

  present_early: BOY_EXPANDED_DIALOGUE.present_early,
  present_afternoon: BOY_EXPANDED_DIALOGUE.present_afternoon,
  absent_edge: BOY_EXPANDED_DIALOGUE.absent_edge,
  absent_streak: BOY_EXPANDED_DIALOGUE.absent_streak,
  late_night: BOY_EXPANDED_DIALOGUE.late_night,
  idle: BOY_EXPANDED_DIALOGUE.idle,
  celebrate: BOY_EXPANDED_DIALOGUE.celebrate,
  welcome_back: BOY_EXPANDED_DIALOGUE.welcome_back,
  companion_switch_tease: BOY_EXPANDED_DIALOGUE.companion_switch_tease,
  whatif_heist: BOY_EXPANDED_DIALOGUE.whatif_heist,
  prof_sync_lower: BOY_EXPANDED_DIALOGUE.prof_sync_lower,
  prof_sync_higher: BOY_EXPANDED_DIALOGUE.prof_sync_higher,
  prof_sync_match: BOY_EXPANDED_DIALOGUE.prof_sync_match,
};

export { DAILY_SECRETS_BOY };
