import type { Doing, Friend } from './minds.ts';

/** The words of the five, all in one place. What they say them about is decided in minds.ts. */

/** How fond somebody has to be of you for a friend, and for a close friend. */
export const BOND = [8, 24] as const;

/** The first words when you walk up to somebody, the fonder the further down. */
export const HOW: Record<Friend, readonly [readonly string[], readonly string[], readonly string[]]> = {
  juno: [
    ['There you are. Anything to measure?', 'Hm? Yes. I was counting planks.'],
    ['I was just thinking that you would know.', 'Good, it is you. Hold the other end of this thought.', 'Sit, stand, lean on something. I have a minute.'],
    ['You again. I am very glad that it is you again.', 'I saved you the good bit of shade.', 'I know that walk. What have you found?'],
  ],
  tam: [
    ['Morning. Or whatever it is.', 'Hm. Hello.'],
    ['Ah. Good. Company.', 'I was hoping you would come by. No reason.'],
    ['My favourite person on the island. Do not tell the goat.', 'There you are. The day can begin.'],
  ],
  tori: [
    ['Hello. One moment, I am in the middle of a headland. There. Done.', 'You have the look of somebody with a question.'],
    ['You came from the left. Nobody ever comes from the left. I like that.', 'Sit down. I have pinned the sea to the table.'],
    ['I had you down for an hour from now. I am glad when I am wrong about you.', 'If I drew a map of good things, you would be a whole coast.'],
  ],
  kira: [
    ['Mind the shavings. Hello!', 'If you lean there it will fall over. Everything else is safe.'],
    ['There you are! Hold this. No, higher. Perfect. Now, what is it?', 'I was about to ask the plank, but you are better at answers.'],
    ['My best pair of extra hands! And the rest of you as well.', 'You know what I like about you? You come back. So few things come back.'],
  ],
  lyra: [
    ['Oh, hello! I was singing to the beans. They will wait.', 'You have sand on your boots. You have had a good day, then.'],
    ['I hoped that was your step.', 'Listen, before you say anything. Is that not a lovely wind?'],
    ['I kept a verse open for you. Come, tell me what goes into it.', 'The day was missing something, and here it is.'],
  ],
};

/** Said before that, when you talk for the first time on a day. */
export const AGAIN: Record<Friend, readonly string[]> = {
  juno: ['A new day. I checked.', 'You look rested. One of us should be.'],
  tam: ['Slept well?', 'New day, same boots.'],
  tori: ['Good to see you upright and facing the right way.', 'New day, new page.'],
  kira: ['Up already? So is the glue.', 'Morning or not, I have coffee in my head.'],
  lyra: ['I dreamt of a whole orchestra of frogs.', 'The birds began without me today.'],
};

/** How each of them names what there is to do. */
export const DO: Record<'tori' | 'kira' | 'lyra', Record<Doing, string>> = {
  tori: { craft: 'work on my chart', beds: 'carry water to the beds', mend: 'hold nails for Kira', shore: 'go down to the shore and watch the water', visit: 'look in on {friend}', help: 'give {friend} a hand with the beds', trip: 'walk to {place} and back, with a pencil', fire: 'sit out with the others until it is dark' },
  kira: { craft: 'plane boards at my bench', beds: 'carry water to the beds', mend: 'go round your fences with a hammer', shore: 'see what the tide has brought in', visit: 'look in on {friend}', help: 'give {friend} a hand with the beds', trip: 'walk to {place} and back, to see how it was built', fire: 'put my feet up with the others until it is dark' },
  lyra: { craft: 'see to my pots', beds: 'water the garden and have a word with it', mend: 'pick the moss off your fences', shore: 'sing to the waves, who never complain', visit: 'look in on {friend}', help: 'help {friend}', trip: 'walk to {place} and back, and listen', fire: 'sing a little with the others until it is dark' },
};

type Sky = 'fair' | 'rain' | 'storm' | 'night';
/** How they are, which has a good deal to do with the sky. */
export const WEATHER: Record<Friend, Record<Sky, readonly string[]>> = {
  juno: {
    fair: ['Well. Everything is level, and so am I.', 'Good. My list is shorter than my pencil today.', 'Warm, dry, and nobody has sawn anything crooked. Very well.'],
    rain: ['Damp. The rule swells when it rains. I have to allow for it.', 'I like the rain. It shows you every mistake in a roof.'],
    storm: ['I am counting between the flash and the bang. It helps.', 'Holding on to my hat, and I do not even have a hat.'],
    night: ['Tired, in the good way.', 'Wide awake. Nights are for sums.'],
  },
  tam: {
    fair: ['Can’t complain. Wouldn’t, either.', 'Sun on my back. That is enough for me.'],
    rain: ['Wet. But I dry.', 'Rain is just the sky putting something down for a minute.'],
    storm: ['It is loud, is it not. Stay close, if you like. For my sake.', 'The roof is holding. I keep looking at it, to be sure.'],
    night: ['Sleepy. Do not let me sit down.', 'Quiet, out here. I like quiet.'],
  },
  tori: {
    fair: ['Clear to the horizon, inside and out.', 'I can see four headlands today. I am in an excellent mood.', 'Well, thank you. I know where I am. It is more than I could say last month.'],
    rain: ['My ink is running and so are my thoughts. But not badly.', 'The coast goes soft in the rain. I draw it with my thumb.'],
    storm: ['I do not care for this wind. I have met its big brother.', 'Better here than out there. Much better here.'],
    night: ['Counting stars. I know most of them by name, and they never answer.', 'Peaceful. On a ship you never quite hear silence.'],
  },
  kira: {
    fair: ['Splendid! I hit my thumb only once.', 'Busy and happy. They are the same word where I come from.', 'I smell of pine and I regret nothing.'],
    rain: ['Wood moves in the rain. You can hear it stretch.', 'Wet shavings everywhere. I look like a hedgehog.'],
    storm: ['Every joint I made is out there being tested. I am so nervous. I am so proud.', 'If the roof goes, I know how to make another. That is what I tell myself.'],
    night: ['My arms are asleep already. The rest of me is catching up.', 'I am building something in my head. It has wheels.'],
  },
  lyra: {
    fair: ['Like a window that somebody has opened.', 'I have sun on my face and dirt under my nails. Perfect.', 'So well that I made up three songs before breakfast.'],
    rain: ['Happy! Everything that grows is drinking at once. Can you hear it?', 'I stood in it on purpose. Do not tell Tori.'],
    storm: ['A little afraid, and a little in love with it.', 'I hum when it thunders. You will have noticed.'],
    night: ['Soft. Night makes everything soft.', 'The crickets and I are taking turns.'],
  },
};

export const FEEL: Record<Friend, { thanks: string; close: string; advice: readonly string[] }> = {
  juno: { thanks: 'And I have not forgotten what you did for me.', close: 'It helps that you ask.', advice: ['I made a list. First on it:', 'In the right order, then.'] },
  tam: { thanks: 'You did me a good turn. I keep those.', close: 'Better now.', advice: ['I would do the nearest thing.', 'Hm. If it were me:'] },
  tori: { thanks: 'I still smile about what you did, by the way.', close: 'Better for seeing you. I have it in writing.', advice: ['Every journey is one leg at a time. The next one:', 'By my reckoning:'] },
  kira: { thanks: 'And I am still glad of what you gave me!', close: 'And now even better!', advice: ['Oh, I know this one!', 'Start with whatever is half done. That would be:'] },
  lyra: { thanks: 'You made me so happy, you know.', close: 'And happier with you here.', advice: ['If you ask the wind, it says:', 'I would follow your nose. But also:'] },
};

/** What they think of each other. */
export const OPINION: Record<Friend, Partial<Record<Friend, string>>> = {
  juno: {
    tam: 'Tam? He lifts first and asks later. I measure first and lift never. We are one whole person.',
    tori: 'Tori draws to scale. I could have wept.', kira: 'Kira cuts by eye, and it fits. It always fits. It keeps me awake at night.',
    lyra: 'Lyra asked me how long a song is. I said three and a half minutes. She said, no, how LONG. We talked until dark.',
  },
  tam: {
    juno: 'Juno? Smartest person I know. Once measured my sandwich.', tori: 'Tori knows where everything is. I know where the soup is. It works.',
    kira: 'Kira laughs at my jokes. I make about one a week.', lyra: 'When Lyra sings I stop what I am doing. Good excuse to stop.',
  },
  tori: {
    juno: 'Juno and I checked each other’s distances. We differ by one pace in a thousand. We have decided to blame the island.',
    tam: 'Tam is like a harbour. Nothing much happens there, and you are always glad to reach it.',
    kira: 'Kira kept us afloat for two days with a mattress and bad language. I would sail with her anywhere.',
    lyra: 'Lyra steers by feeling. It is wrong, and it works, and I have stopped arguing.',
  },
  kira: {
    juno: 'Juno gave me a pencil. My own pencil. I have never been so honoured.', tam: 'Tam carried my whole bench across the yard, with me on it.',
    tori: 'Tori pretends to be stern. Ask her who cried when we saw your fire on the beach.', lyra: 'Lyra talks to seedlings and I talk to timber. Between us nobody gets a word in.',
  },
  lyra: {
    juno: 'Juno hums when she counts. Always the same three notes. I have built a whole song on them.', tam: 'Tam is shy, and he has a beautiful low voice. I am working on him.',
    tori: 'Tori sat up with me every night in the wreck. She said it was to watch the tide. It was not the tide.', kira: 'Kira makes me laugh until I have to sit down. Then she makes me something to sit on.',
  },
};

/** What they say after a dance: when it went wrong, when it went well enough, and when you were in step all the way. */
export const DANCED: Record<Friend, readonly [string, string, string]> = {
  juno: ['We were out by half a beat, on average. I enjoyed every half.', 'Eleven good turns and one surprise. I liked the surprise.', 'Not one step out. I counted. Then I forgot to count, and that has never happened to me.'],
  tam: ['Sorry about your foot. And the other one.', 'That was all right, that was. Again?', 'Did not know I could do that. Did you know I could do that?'],
  tori: ['We went north where the tune went south. I have been on worse courses.', 'A fair wind and only one collision. Thank you.', 'You steer with two fingers. I would follow that anywhere on a floor.'],
  kira: ['Ha! We nearly went in the pot! Again, again!', 'You jump well for somebody with boots on.', 'That was a dovetail! That was two people cut from one board!'],
  lyra: ['The tune forgives everything. So do I.', 'You listen with your feet. Not many do.', 'For a moment there I could not tell which of us was the music.'],
};

/** What they say when you talk to them at the festival. */
export const FEAST: Record<Friend, readonly string[]> = {
  juno: ['The bunting is not level. I have decided that tonight it need not be.', 'I worked out how many sparks there are. Then the fire laughed at me.'],
  tam: ['Good fire. Good people. I have no more words, I used them up dancing.', 'Came for the food. Stayed for the fire. Also for the food.'],
  tori: ['From the sea this must look like a small star that has come ashore.', 'On the ship we danced in socks, so as not to wake the cook. This is better.'],
  kira: ['Look at that fire! Whoever stacked that wood knows what wood is for!', 'My drum has a crack in it. That is why it sounds so friendly.'],
  lyra: ['There is a tune that I only play when the fire is low and everybody has stopped pretending not to be tired.', 'Listen, the waves are a little behind the beat. I am waiting for them.'],
};

export const GREET = {
  there: ['That was {when}, was it not?', 'I still see it before me.', 'And we were there!'],
  heard: ['That was {when}, they tell me.', 'I heard all about it.', 'Everybody talked of it.'],
} as const;

type Lines = Partial<Record<Friend | 'all', readonly string[]>>;
/** What each of them makes of things that happen. {what} is the thing itself. */
export const RECALL: Record<string, Lines> = {
  sunset: {
    juno: ['The sunset, from the bench. I have not measured it. I thought about measuring it, and then I did not.'], tam: ['That sunset. I keep seeing it when I shut my eyes.'],
    tori: ['That sunset from the bluff. I put a small sun on the chart, just there.'], kira: ['We sat on that bench and I did not fix it once. That is how good the sunset was.'], lyra: ['I am still humming that sunset. It comes out in a minor key, and very happy.'],
  },
  rescue: {
    tori: ['I had counted the planks in that cabin. A hundred and twelve. Then the door moved, and I lost count, and I have never been so happy to lose count.'],
    kira: ['You lifted that mast off the door! I had told them it would take four people and a mule.'],
    lyra: ['The first thing that I saw was your hand, and the sky behind it. I have both in a song.'],
    juno: ['Three voices behind a door. I measured the gap in the planks so that I would not think about it.'], tam: ['Heavy, that mast. I would do it again.'],
  },
  house: {
    juno: ['A house, where there was only grass and an opinion. I still walk round it and check the corners.', 'We built that. You, me, and a rule with one end chewed.'],
    tam: ['Our own roof. First one I ever helped with that stayed up.'],
    tori: ['I put your house on the chart. In ink.'], kira: ['I tapped every post in your house the first night. They all said yes.'], lyra: ['Your house has a sound, you know. In the evening, when the wood cools. It is like somebody saying: well, then.'],
  },
  mill: {
    juno: ['The mill! Twelve tonnes of oak going round because you put the right wheel in the right place. I may frame the sum.'], tam: ['Mill is turning. I can hear it from here. Like a big slow heart.'],
    tori: ['Now I can take a bearing on those sails from anywhere. Thank you for that.'], kira: ['You got the mill going! Gears taller than a door, and they run like butter.'], lyra: ['The sails go whoosh and the gears go tock. I have been trying to find a tune that fits in between.'],
  },
  light: {
    juno: ['The Skerry Light. I timed it. Not one second out.'], tam: ['That light. Nobody needs to be lost any more.'],
    tori: ['When the great light came on I had to sit down. If it had burnt that night, we would have seen the rocks. Nobody will miss them again, because of you.'], kira: ['That lamp turns on a weight and a wheel. So simple. I could kiss whoever made it.'], lyra: ['At night the beam comes past the window like a big slow bird.'],
  },
  lock: {
    juno: ['A barge, going uphill, on water. I knew how it works and my mouth still fell open.'], tam: ['Hauled that barge myself once, years back. Good to see the lock move again.'],
    tori: ['With the lock open, the river is a road again. I had to redraw the whole middle of the map. Gladly.'], kira: ['Those lock gates lean on each other and the water holds them shut. That is the best joke in carpentry.'], lyra: ['When the sluices open it is like the whole river breathing out.'],
  },
  dial: {
    tori: ['You mended the tide dial on Merrow Rock. I can plan a week ahead now. I am unbearable.'], juno: ['A clock for the sea. I like that it admits to being late every day.'], all: ['You set the great dial, and the sea has a clock again.'],
  },
  boat: {
    kira: ['A boat of your own building, and she floats! I looked her over when you were asleep. Lovely lines.'], tori: ['She sits well in the water. I would trust her as far as the horizon, and I am careful with horizons.'],
    juno: ['She does not leak. I checked with a dry sock.'], tam: ['Good boat. Big enough for me. Just.'], lyra: ['New boats are like new songs. You do not know them until you have been out with them in the dark.'],
  },
  trees: {
    lyra: ['All those little trees you put in! I go round and say good morning. It takes longer every day, and I am glad.'], juno: ['I make it {what} trees planted. Each one exactly where you put it.'], tam: ['Nice, putting something back.'],
    kira: ['You plant them, I will wait. I am very patient, for a thing that will be a table.'], tori: ['There is a patch on my chart marked “wood, future”. That is yours.'],
  },
  goat: { lyra: ['The goat has chosen you! She does not do that for everybody. She ate my hat.'], tam: ['That goat. She leans on your leg when she likes you.'], all: ['You made friends with the goat. She told everybody, as far as a goat can.'] },
  cat: { kira: ['The cat sleeps in my shavings. I have stopped sweeping.'], tori: ['The cat walked across a wet chart. There is now a range of small hills in the bay.'], all: ['A cat has moved in. That is how you know it is a good house.'] },
  garden: { lyra: ['Your first beds! I put my ear to the ground. They are talking already.'], all: ['A garden. Now we are staying.'] },
  lights: { juno: ['Four lights. I have not walked into anything for days.'], tori: ['From the shore your lamps look like a small town. Population: us.'], all: ['It is a different place in the evening, with your lights. I stay out longer.'] },
  fish: { tori: ['You caught {what}? From the rocks or from the boat? No, do not tell me. I want to work it out.'], all: ['You landed {what}! I saw it with my own eyes, and next year it will be twice as long.'] },
  dish: { kira: ['I smelled {what} from the bench and cut a board too short.'], tam: ['You made {what}. I had some. Then I had some more.'], all: ['You cooked {what}! I had the corner that sticks to the pan. That is the best bit.'] },
  fest: {
    juno: ['The {what} festival. I still find sand in my rule.', 'I have the {what} festival down as a success. There is no column for how much.'], tam: ['That festival. My feet still talk about it.'],
    tori: ['On the way home I looked back, and the sand was still glowing. I have marked the place with a small fire on the chart.'], kira: ['The festival! I have drummed on everything since. Ask Tori. Ask the door.'],
    lyra: ['I have written down the tune from that night. It will not stay still on the paper.'],
  },
  dance: {
    juno: ['We danced. I have thought about it in numbers and it does not come out even, and I do not mind.'], tam: ['You danced with me. In front of people. That was good of you.'],
    tori: ['I have been humming what we danced to. Kira says I am flat. I am not flat, I am happy.'], kira: ['You and me round that fire! I told the bench all about it.'],
    lyra: ['I played for everybody that night, and danced with you. That is the right way round.'],
  },
  storm: { tori: ['That storm. I lay awake and told myself: this is a house, it does not sail.'], lyra: ['We sang all through that storm. Kira took the thunder’s part.'], all: ['What a storm that was. And in the morning everything was still standing.'] },
  place: { all: ['{what}! I am glad that we went.', 'We saw {what} together. I would go again tomorrow.'] },
  wish: { all: ['You remembered what I had asked for. People say that they will. You did.'] },
  walk: { tori: ['I walked to {what} and back. Six thousand four hundred steps. Six thousand four hundred and two, back.'], kira: ['I walked to {what}. I touched everything that was made by hand.'], lyra: ['I walked to {what}, and sat there until the birds forgot me.'] },
};

/** And what they say when they were not there. An empty list means that they say nothing. */
export const HEARD: Record<string, Lines> = {
  sunset: { all: [] },
  rescue: { juno: ['You got those three out of the wreck. I have set out three more cups, in order of height.'], tam: ['You lifted that mast. Heard it from the beach.'] },
  storm: { all: [] },
  fest: { all: [] },
  dance: { all: [] },
  place: { all: ['You have been to {what}. I want to hear everything.', '{what}! Did you see it in good light?'] },
  fish: { all: ['They say you landed {what}. I was told how long it was three times, and it grew.'] },
  dish: { all: ['You cooked {what}, and I could smell it from outside. That was unkind, and wonderful.'] },
  dial: { tori: ['The tide dial on Merrow Rock is going! I can plan a week ahead now. I am unbearable.'], juno: ['A clock for the sea. I like that it admits to being late every day.'], all: ['Somebody told me that the sea has a clock again. That was you, then.'] },
  light: { all: ['They say that the great light is burning. Nobody need miss those rocks again.'], tori: ['The great light is burning! If it had burnt on the night of our gale, we would have seen the rocks. I am so glad, and a little cross with the calendar.'], juno: ['The Skerry Light is turning again. Ten seconds to a flash. I counted from here.'], kira: ['That lamp turns on a weight and a wheel. So simple. I could kiss whoever made it.'] },
  lock: { all: ['The lock works again, I hear. A barge going uphill! I want to see that.'], juno: ['I hear the barge went up. On water. Uphill. I knew that it would, and I am still grinning.'] },
};

/** A few words between two of them. `about` is what has to have happened first. */
export interface Scrap { a: Friend; b: Friend; about?: string; lines: readonly string[] }
export const CHATTER: readonly Scrap[] = [
  { a: 'tori', b: 'kira', lines: ['Is that my ruler?', 'It was. Now it is a very small shelf.'] },
  { a: 'tori', b: 'kira', about: 'light', lines: ['Did you see the light come round last night?', 'I saw you seeing it. You waved.'] },
  { a: 'tori', b: 'kira', about: 'boat', lines: ['Would you sail in that boat?', 'I would live in that boat.', 'Good. That is two of us.'] },
  { a: 'tori', b: 'kira', about: 'storm', lines: ['You slept through the whole storm.', 'I was listening to the joints with my eyes closed.'] },
  { a: 'tori', b: 'lyra', lines: ['What rhymes with “sounding lead”?', '“Toast and bread”.', 'This is why I do not write songs.'] },
  { a: 'tori', b: 'lyra', about: 'wish:lyra', lines: ['You are humming a new one.', 'It is about a walk that somebody took me on.'] },
  { a: 'tori', b: 'lyra', lines: ['High water is at the turn of the night.', 'Say that again. Slower. It is nearly a verse.'] },
  { a: 'tori', b: 'lyra', about: 'trees', lines: ['You have named all the seedlings?', 'Only the ones that answered.'] },
  { a: 'kira', b: 'lyra', lines: ['Hold this board and sing something straight.', 'Songs are not straight.', 'Then something with corners.'] },
  { a: 'kira', b: 'lyra', about: 'mill', lines: ['Listen, the mill. It is a little faster today.', 'You can hear that?', 'You can hear a beetle sneeze. Do not look at me like that.'] },
  { a: 'kira', b: 'lyra', about: 'cat', lines: ['Your cat is on my bench.', 'She is not my cat.', 'Then whose song was that about fish?'] },
  { a: 'kira', b: 'lyra', about: 'wish:kira', lines: ['You are very pleased with yourself today.', 'I got something that I had asked for. Ask me about it. Ask me!'] },
  { a: 'juno', b: 'kira', lines: ['You did not measure that.', 'I did. With my heart.', 'How long is it?', 'Exactly.'] },
  { a: 'juno', b: 'tori', lines: ['I make it forty-one paces to the shore.', 'Forty-one and a half.', 'You have short legs.', 'You have rude legs.'] },
  { a: 'juno', b: 'lyra', lines: ['You hum when you count.', 'I do not.', 'Seven, eight, hm-hm, nine.'] },
  { a: 'tori', b: 'kira', about: 'fest', lines: ['You drummed until the skin was warm.', 'And you danced until your boots were.', 'Somebody had to use up the drumming.'] },
  { a: 'kira', b: 'lyra', about: 'fest', lines: ['What was the slow one called?', '“High Water at the Turn of the Night”.', 'I cried all over my drum. Do not write that down.'] },
  { a: 'tam', b: 'kira', lines: ['Want that moved?', 'Want me moved as well? I like the ride.'] },
  { a: 'tam', b: 'tori', lines: ['Which way is home?', 'You are standing in the doorway, Tam.', 'Just checking.'] },
  { a: 'tam', b: 'lyra', lines: ['Hm, hm, hm.', 'You were singing!', 'I was clearing my throat.', 'In tune!'] },
];
