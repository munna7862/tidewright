import type { Food } from './farm.ts';
import type { Friend } from './minds.ts';

/** The four whom Tam may come to love. All of them are grown women, and each makes up her own mind. */
export const WOMEN = ['juno', 'tori', 'kira', 'lyra'] as const;
export type Woman = (typeof WOMEN)[number];
export const isWoman = (f: Friend): f is Woman => (WOMEN as readonly string[]).includes(f);

export interface HeartState {
  /** Whom Tam is walking out with, if anybody, and since when. */
  with: Woman | null;
  since: number;
  /** How near each of them feels to him, beyond friendship. */
  warm: Record<Woman, number>;
  /** The days on which a kind word and a gift last counted. */
  days: Record<Woman, [word: number, gift: number]>;
  /** With whom it ended last, and on which day. */
  parted: { who: Woman; day: number } | null;
  /** Whom he asked last, and on which day. */
  asked: { who: Woman; day: number } | null;
  /** With whom something has been shared that she wanted first. It stays so when the day itself is forgotten. */
  been: Woman[];
  /** Who has shown how she feels, and who has said it. */
  shown: Woman[];
  told: Woman[];
}
const each = <T>(make: () => T): Record<Woman, T> => Object.fromEntries(WOMEN.map((w) => [w, make()])) as Record<Woman, T>;
export const newHearts = (): HeartState => ({ with: null, since: 0, warm: each(() => 0), days: each(() => [-1, -1]), asked: null, parted: null, been: [], shown: [], told: [] });

/** What one of them is like in this. */
interface Nature {
  /** How near she has to feel before she would say yes. */
  sure: number;
  /** What has to have happened first, as the beginning of a memory's key, and what she says while it has not. */
  first: string;
  wants: string;
  /** What she loves to be given. */
  gift: Food;
  about: readonly string[];
  /** Her answers to a kind word: as a friend, and when her heart is in it. */
  kind: readonly (readonly [string, string])[];
  given: string;
  enough: string;
  sign: string;
  yes: string;
  early: string;
  /** They have only just gone back to being friends. */
  sore: string;
  /** He has courted somebody else a day or two ago, or is with her. */
  second: string;
  taken: string;
  /** She asks him, and what she says if he would rather stay friends. */
  asks: string;
  friends: string;
  parting: string;
  hug: readonly string[];
  love: readonly string[];
  /** While the sun goes down: as friends, and as more than that. */
  sunset: readonly [string, string];
}

export const NATURE: Record<Woman, Nature> = {
  juno: {
    sure: 9, first: 'sunset:juno', wants: 'I make decisions in good light. There is a bench by Gannet Mill that looks west. Sit through a whole sunset with me there, and do not talk about planks.', gift: 'mango',
    about: ['I am thirty. I learnt to measure from my grandmother, who built bridges and distrusted everybody who guessed.', 'I came here to survey the island in two weeks. That was four years ago. It keeps being more island than I planned for.', 'I talk to you more than I have talked to anybody. I did not plan that, either.'],
    kind: [['You say I have good eyes for a line? Well. So have you. We should both stop before it gets crooked.', 'I had a sentence ready in case you ever said something like that. I have forgotten it. Say it again.'], ['That was kind. I will write it down under “kind”.', 'You make it very hard to hold a pencil straight.']],
    given: 'For me? And ripe to the day. You looked at it properly before you picked it.', enough: 'One is a present. Two are a harvest. Keep that one.',
    sign: 'Juno starts to say something, looks at her rule instead, and then at you again.',
    yes: 'I have gone over it from every side, and it comes out the same each time. Yes. I would like that very much. Hold my hand for a moment, I want to see whether it fits. It does.',
    sore: 'Not so soon. I have only just put the pencil down. Give me some days to be your friend first.',
    early: 'I do not know yet, and I will not give you a guess. Not you. Ask me again when I have had time to be sure.',
    second: 'You have been saying such things to somebody else, and not long ago. I am not the second measurement, Tam. Let some days go by.', taken: 'You are walking out with {her}. Be good to her. I mean it, and I will check.',
    asks: 'I have something to say, and I have practised it, so please let me get to the end. I am in love with you. I checked twice. Would you walk out with me?', friends: 'Then that is what it is, and it is a good thing to be. I asked a clear question and you gave a clear answer. Come on, the planks are waiting.',
    parting: 'Thank you for saying it straight. I will be sad for a while, and after that I will be your friend. In that order.',
    hug: ['She stands quite stiff for a second, and then not at all.', 'Her pencil falls out from behind her ear. Neither of you picks it up.'],
    love: ['There you are. I was not waiting. I was facing your way.', 'I measured the bench. There is exactly room for two. I may have moved the end.', 'I had a bad sum this morning, and then I thought of you, and it was still a bad sum, but I did not mind it.'],
    sunset: ['It goes down when I said it would. I like a thing that keeps its promises.', 'I know how far away it is, and how fast we turn. And still I think that it is doing this for us.'],
  },
  tori: {
    sure: 8, first: 'out:tori', wants: 'We have never gone anywhere, you and I, just the two of us. Take me out for a walk one day, and then ask me.', gift: 'coconut',
    about: ['I am thirty-four. I have been round two capes, and I was sick on both of them.', 'My mother sailed, and her mother too. I was the first in the family who wrote anything down.', 'I have lived in eleven harbours. I never unpacked the last box in any of them. I have begun to wonder about that.'],
    kind: [['Careful. I have been known to believe things like that.', 'Say that on the lee side next time. I want to hear every word of it.'], ['You are a fair wind, do you know that?', 'There is a star that I steer by when there is nothing else. Lately I look for you first.']],
    given: 'A coconut! On the ship we drank to people with these. To you, then.', enough: 'I still have the other one. Let me thank you for it properly before you bring more.',
    sign: 'Tori looks at you a moment longer than she needs to, and then very hard at the horizon.',
    yes: 'Yes. I have been looking for the right harbour for a long time, and I had begun to think that I had drawn it wrong. Yes, Tam.',
    sore: 'We have only just come about, you and I. Let the sea settle before you put out again.',
    early: 'I like you too well to say yes in a hurry. Give it time. I am not going anywhere, and that is not a thing that I often say.',
    second: 'Only the other day your wind blew towards somebody else. I do not sail on a wind that turns so fast. Let it settle.', taken: 'You have {her}, and she has you. That is a good chart. Do not draw over it.',
    asks: 'I am a navigator, so I will say where we are. I think about you when I wake, and I would rather be near you than at sea. Would you have me?', friends: 'Ah. Well. It is better to know where the rocks are. I am glad that I asked, and I am still your friend, and I still owe you a fish.',
    parting: 'Then we come about. No hard feelings, Tam, only some wet ones. Leave me to my charts for a day.',
    hug: ['She smells of salt and ink, and holds on a little longer than a greeting takes.', 'She puts her chin on your shoulder and looks out to sea over it.'],
    love: ['I marked our house on the chart with a heart. Juno says there is no such sign. There is now.', 'Come here, you have sand on your collar. No, you have not. I only wanted you to come here.', 'I slept through the whole night again. I never used to. That is you.'],
    sunset: ['Red at night. Tomorrow will be kind to us.', 'I have seen it go down over five seas. I never wanted to hold anybody’s hand at the others.'],
  },
  kira: {
    sure: 7, first: 'dance:kira', wants: 'You cannot ask me that before we have danced! Anybody can talk. Take me round the festival fire, and then ask me again.', gift: 'banana',
    about: ['Twenty-nine! Nine of them with a hammer. Before that I was no use to anybody.', 'I have four brothers. That is why I talk loud and eat fast.', 'I have built six boats and never one house. Yours is the first thing I ever fixed that stayed where it was.'],
    kind: [['Oh! Now I have gone red. Look away. Look at the plank. Lovely plank.', 'You cannot say that while I am holding something sharp! Say it again when I have put it down.'], ['Ha! You are not so bad yourself, for somebody who bends nails.', 'I was cross about a knot all morning, and now I cannot even remember which.']],
    given: 'You know that I love these! Half each. No? All for me? Right, I like you even more.', enough: 'I have just had one! If I eat another I will have to lie down on the bench.',
    sign: 'Kira hands you a nail that you did not ask for, and does not let go of it at once.',
    yes: 'YES! Yes. Sorry, that was loud. Yes, of course, you great wonderful fool, I thought that you would never ask!',
    sore: 'No! You cannot glue it again while it is still wet from breaking. Some days, Tam. Maybe more.',
    early: 'Hm! Nearly! It is like glue, you cannot hurry it. Press a bit longer and it holds for ever. Ask me again soon.',
    second: 'You have been sweet to somebody else, I have ears! I am nobody’s spare part. Come back when you know what you are building.', taken: 'You have got {her}! Do not ever make her sad, or I will plane your boots.',
    asks: 'Right. I cannot hold it in, I have dropped three chisels today. I love you. There! It is out! Do you want to be my sweetheart, or do we pretend that I said something about wood?', friends: 'Something about wood, then! No, no, it is all right. It is. Give me a day, and I will be laughing about it. I am nearly laughing now.',
    parting: 'Well, that hurts. But a joint that does not fit should not be hammered. Off you go. I will make something very ugly and feel better.',
    hug: ['She lifts you clean off the ground, and then looks surprised about it.', 'Sawdust everywhere. It is worth it.'],
    love: ['I carved our letters into a plank. Do not tell Juno, she measured that plank.', 'There he is! Everybody, there he is! What do you mean, they know?', 'I made you a spoon. It is a bad spoon, but I thought of you the whole time.'],
    sunset: ['Look at that! Who planed THAT?', 'I never sit still this long. I do not know what you have done to me. Do not stop.'],
  },
  lyra: {
    sure: 7.5, first: 'sunset:lyra', wants: 'That is a question for the end of a day. There is a bench by Gannet Mill. Watch the sun go down with me there some evening, and then ask me again.', gift: 'sunflower',
    about: ['I am thirty-one, and I have been a cook, a gardener and a very bad postwoman. I kept stopping to listen.', 'I learnt the fiddle from a neighbour who had no teeth and no patience. I miss him every time I tune it.', 'In the wreck I promised myself that if we got out I would say what I feel, when I feel it. I am still practising.'],
    kind: [['What a lovely thing to say. I will keep it in my apron.', 'Oh. I had a tune in my head, and now it has words.'], ['You say that as if it were nothing. It is not nothing.', 'When you talk like that, even the beans lean over to listen.']],
    given: 'It looks like you when you are pleased! I will put it where the morning gets in.', enough: 'The first one has not even turned its head yet. Let them miss each other a little.',
    sign: 'Lyra stops humming when you come, and begins again more softly.',
    yes: 'Yes. Oh, yes. I have been singing it at you for days, did you not hear? Yes.',
    sore: 'That song has only just stopped. Let it be quiet for some days.',
    early: 'I feel something, and it is still small and green. Do not pull at it to make it grow. Ask me again when it has had some sun.',
    second: 'You sang to somebody else a day or two ago. I want a song of my own, Tam. Wait until it is one.', taken: 'You and {her}. I hear it whenever the two of you laugh. Look after that sound.',
    asks: 'I promised myself to say what I feel, so here it is. Everything that I have written since you opened that door is about you. Would you be my sweetheart?', friends: 'Thank you for telling me so gently. Some songs are for friends, and they are good songs too. I will change a word here and there.',
    parting: 'Then it was a short song and a true one. I am going to sit with the goat for a while. She is a good listener.',
    hug: ['She hums while she holds you, and you can feel it.', 'Something in her pocket is growing. She says not to worry about it.'],
    love: ['I put a flower in your boot. Did you find it? Did you stand on it? It does not matter.', 'I dreamt that the house could sing. It sang your name, a bit flat.', 'Sit by me. You do not have to say anything. That is my favourite thing that you say.'],
    sunset: ['Shh. Listen. It makes a sound when it touches the water. You have to want to hear it.', 'If I could keep one evening in a jar, it would be this one, with you in it.'],
  },
};

/** What the others say about it, once word has gone round. */
export const GOSSIP: Record<Friend, string> = {
  juno: 'You and {her}. I had it down as likely. I am very glad, and I owe Kira a banana.', tam: 'Seems I am in love. Nobody told me it would be so noisy in here.',
  tori: 'You and {her}! I saw that coming from two headlands away. Fair winds, both of you.', kira: 'You and {her}! I KNEW it! I told the bench weeks ago!',
  lyra: 'You and {her}. The whole house sounds different. Warmer, somehow. I have begun a tune about it.',
};

/** Rules for all of it. What happens in the world is told to it from outside. */
export class Hearts {
  state: HeartState;
  constructor(state: HeartState) {
    this.state = state;
  }

  sweet(f: Friend): boolean {
    return this.state.with !== null && this.state.with === f;
  }

  add(w: Woman, n: number): void {
    this.state.warm[w] = Math.max(0, this.state.warm[w] + n);
  }

  /** Something has happened that is remembered under `key`. */
  notice(key: string): void {
    for (const w of WOMEN) if (key.startsWith(NATURE[w].first) && !this.state.been.includes(w)) this.state.been.push(w);
  }

  /** Nobody else is in the way. */
  free(w: Woman): boolean {
    return this.state.with === null || this.state.with === w;
  }

  /** Something that counts once a day. Returns whether it did. */
  daily(w: Woman, what: 0 | 1, day: number, n: number): boolean {
    if (this.state.days[w][what] === day) return false;
    this.state.days[w][what] = day;
    this.add(w, n);
    return true;
  }

  sure(w: Woman): boolean {
    return this.state.warm[w] >= NATURE[w].sure;
  }

  /** Whether she would say yes if he asked today, and if not, why not. */
  answer(w: Woman, day: number): 'yes' | 'early' | 'wants' | 'sore' | 'second' | 'taken' {
    const { with: now, asked, parted, days } = this.state;
    if (now && now !== w) return 'taken';
    if (parted && day - parted.day < 3) return parted.who === w ? 'sore' : 'second';
    if (asked && asked.who !== w && day - asked.day < 3) return 'second';
    // Kind words and presents for somebody else, yesterday or today, do not go unnoticed in one house.
    if (WOMEN.some((o) => o !== w && Math.max(...days[o]) >= 0 && day - Math.max(...days[o]) < 2)) return 'second';
    if (!this.state.been.includes(w)) return 'wants';
    return this.sure(w) ? 'yes' : 'early';
  }

  begin(w: Woman, hours: number): void {
    Object.assign(this.state, { with: w, since: hours, asked: null });
  }

  /** They go back to being friends, and for some days nobody wants to hear of it. */
  part(day: number): void {
    const { with: w } = this.state;
    if (!w) return;
    this.state.warm[w] = Math.min(this.state.warm[w], NATURE[w].sure * 0.4);
    this.state.with = null;
    this.state.parted = { who: w, day };
  }
}

/** What Tam says while you are Juno and the two of them are together. */
export const TAM = {
  love: ['There you are. Tea is on. I made two without thinking, and then I thought, and I was glad.', 'I whittled you a pencil. It has no lead in it yet. It is mostly feelings.', 'I was no good at saying things before I met you. I am still no good at it, but now I do it anyway.'],
  sunset: ['Not a bad end to a day. I would not swap it for a dry pair of socks, and I thought about it.', 'I could watch this every night. I mean the sun as well.'],
} as const;
