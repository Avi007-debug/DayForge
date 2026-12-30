import type { QuoteTone } from "@/lib/types";

// 100 ready messages, used whenever AI can't write one. {ctc} becomes the person's target package.
const LINES = `
Pick the one task you'd be relieved to finish. Do that first. {ctc} starts there.
An hour with your phone in another room is worth three with it beside you. {ctc} needs that hour.
Write down what confused you yesterday. Clearing it up today is real {ctc} preparation.
Solving a problem twice teaches more than solving two once. Revisit an old one on your way to {ctc}.
Explain today's topic out loud. If you get stuck, you've found the gap between you and {ctc}.
You won't remember this ordinary day, but {ctc} is mostly made of days like it.
Small finished work beats big planned work. Finish something small for {ctc} today.
Before you look at the solution, give the problem ten more minutes. {ctc} interviews reward that patience.
The syllabus looks endless from here. Today's part isn't. Do today's part and {ctc} moves closer.
Nobody asks how motivated you were. They ask what you can build and solve. That's the {ctc} test.
Make the first step so easy that skipping it feels silly. Then keep going towards {ctc}.
Read the question twice, code once. It saves time today and in the {ctc} interview.
If yesterday slipped, leave it there. {ctc} depends on what you do from this morning on.
Your notes are a letter to yourself the night before the {ctc} interview. Write them clearly.
Speed comes after accuracy. Get it right slowly today; {ctc} pace will follow.
One concept, fully understood, is a good day. Stack enough of those and you're at {ctc}.
The topic you keep postponing is probably the one a {ctc} interviewer will ask about.
Close the extra tabs. One window, one task, one step towards {ctc}.
Compare yourself with last month's you. That's the only race that ends at {ctc}.
Forgetting is normal. Revising is the fix. Give an old topic ten minutes for {ctc}.
Being stuck means you've reached the useful part. Stay with it a little longer; {ctc} is learnt here.
Test your own code before anyone else does. {ctc} teams hire that habit.
A plan you follow at 70% beats a perfect one you abandon. Keep the {ctc} plan alive today.
Dry-run it on paper. If it works there, it will work on a whiteboard in a {ctc} interview.
Sleep is part of the preparation. A rested mind is what you'll take into the {ctc} interview.
Ask why the solution works, not only whether it passed. {ctc} questions begin with why.
Start before you feel ready. Ready usually turns up ten minutes in, and {ctc} is further along the same road.
Make a list of your mistakes. It's the most personal {ctc} study guide you'll ever have.
Easy problems done carefully build the base that hard {ctc} rounds stand on.
There's no secret syllabus for {ctc}. There's the work, and there's coming back to it tomorrow.
Say the time complexity before you write the code. It's a small habit that sounds like {ctc}.
Today's effort won't show today. It shows on the day someone offers you {ctc}.
Protect your best hour. Give it to the hardest task, and let {ctc} have the best of you.
Building something small teaches what ten videos can't. Build for {ctc}.
A wrong answer you understand is worth more than a right one you copied. That's how {ctc} is earned.
Set a timer, start, and stop when it rings. Repeat until {ctc}.
Your future team at {ctc} will care that you finish things. Practise finishing.
Go one level deeper than you need to today. Depth is what separates {ctc} candidates.
You already know how to do hard things. You've done some. {ctc} is a longer version of that.
Break it down until the next step takes fifteen minutes. {ctc} is reached fifteen minutes at a time.
Read someone else's solution after your own. Two ways of thinking are better than one for {ctc}.
Boring days count the same as exciting ones. Put this one towards {ctc}.
Practise saying "I don't know, but here's how I'd find out." It's a strong answer at {ctc}.
Draw the system before you describe it. Boxes and arrows have carried many {ctc} interviews.
Don't wait for a free day. Use the free half hour you have; {ctc} will take it.
Edge cases are where offers are won. Check the empty input, and think like a {ctc} engineer.
A short session today keeps tomorrow's easier. Keep the thread to {ctc} unbroken.
Progress feels slow from the inside. Look at what you couldn't do a month ago, then get back to {ctc}.
Choose fewer topics and finish them. Half-learnt chapters don't help in a {ctc} round.
Treat practice like the interview and the {ctc} interview will feel like practice.
Every bug you fix alone makes the next one less scary. {ctc} work is full of next ones.
If it's hard to start, open the file and read one line. {ctc} has begun with less.
Tidy desk, clear goal, first task. That's all the ceremony {ctc} needs.
Your résumé lists what you did. Today decides what it can say about {ctc}.
Learn the basics so well that they bore you. {ctc} rounds are basics under pressure.
Take the break you planned, not the one that happened to you. Then return to {ctc}.
Teach a friend one thing you learnt this week. If they get it, you're ready for {ctc} on that topic.
Rejections happen to people who applied. Keep preparing, keep applying, keep {ctc} in sight.
Ten good questions reviewed beat fifty rushed. Go for quality on the way to {ctc}.
Think in patterns: what does this problem remind you of? That's a {ctc} question in disguise.
Tomorrow's you is relying on today's you for {ctc}. Leave them a good start.
When you want to quit, finish the current line first. {ctc} is often one line further.
Know your projects better than anyone. In a {ctc} interview, they're the questions you can prepare for.
Write code a tired teammate could read. At {ctc}, that teammate is often you.
You don't have to enjoy every session. You only have to show up for {ctc}.
Pick one weak spot and give it a week. That's how a {ctc} profile gets rounded out.
Discipline is remembering what you want at 9 PM as clearly as at 9 AM. You want {ctc}.
Look up less, think more. The {ctc} interview room has no search bar.
Finish the day with one line: what did I learn? It adds up to {ctc}.
Hard work is easier with a clear target. Yours is {ctc}. What's today's piece of it?
Let the first draft be bad. You can improve something that exists, and {ctc} work is mostly improving.
You're allowed to go slowly. Just don't leave the road to {ctc}.
Guard the streak on your worst day. One small task still counts towards {ctc}.
Time a problem today. Knowing your real pace is useful before a {ctc} round.
Being curious is an advantage. Follow one "how does that work?" today, all the way to {ctc}.
Trade twenty minutes of scrolling for twenty of solving. Do it daily and see {ctc} differently.
Good engineers ask good questions. Practise asking before solving, as you would at {ctc}.
Revision isn't going backwards. It's making sure the path to {ctc} holds.
Celebrate the finished task for a minute. Then choose the next one for {ctc}.
Nothing you learn properly is wasted. It'll turn up again, maybe in the {ctc} interview.
Do the uncomfortable topic while your mind is fresh. {ctc} will thank your morning.
A clear explanation beats a clever trick. Aim for clear, and {ctc} gets closer.
If the plan is too heavy, make it lighter, not optional. {ctc} needs a plan you can keep.
Count hours if you like, but count finished things too. {ctc} is measured in the second one.
One mock interview tells you more than a week of guessing. Book one for {ctc}.
You chose {ctc} for a reason. Read that reason again, then start.
Memorise less, connect more. {ctc} interviewers change the question until memory runs out.
Leave a task half-explained in your notes tonight, and tomorrow's start towards {ctc} is easy.
Clean fundamentals, steady practice, honest review. There isn't much more to {ctc}.
The best time to fix a weak topic was last week. The next best is before lunch. {ctc} won't mind.
Use what you learnt today in something you make. Used knowledge is what {ctc} pays for.
Don't break the chain because one link is small. Small links still reach {ctc}.
Stand up, drink water, sit down, begin. {ctc} is built between those ordinary moments.
Somewhere in today's list is the task that matters most for {ctc}. Find it before noon.
Confidence is a record of kept promises. Keep one small one today for {ctc}.
Work at the edge of what you can do. Too easy won't get you to {ctc}, and too hard won't last.
Your competition is mostly people who stopped. Don't stop today; {ctc} is still open.
Track it, review it, adjust it. That's how engineers solve things, and how you'll reach {ctc}.
An evening of real focus can rescue a scattered day. {ctc} accepts late starts.
You're closer to {ctc} than when you set the goal. Do one thing today that keeps that true.
`.trim().split("\n");
export const READY: { id: string; text: string }[] = LINES.map((text, i) => ({ id: `ready-${i}`, text }));

/** The next ready message: a random one not used yet, or after all of them, the one used longest ago. `history` is newest first. */
export function nextReady(ctc: string, history: string[]) {
  const last = new Map<string, number>();
  history.forEach((s, i) => { if (!last.has(s)) last.set(s, i); });
  const unused = READY.filter((q) => !last.has(q.id));
  const pick = unused.length ? unused[Math.floor(Math.random() * unused.length)] : READY.reduce((a, b) => (last.get(b.id)! > last.get(a.id)! ? b : a));
  return { text: pick.text.replaceAll("{ctc}", ctc), source: pick.id };
}

/** What each AI message is about. Moving through these keeps the messages from sounding alike. */
export const ANGLES = [
  "starting the next task", "revising something old", "learning from a mistake", "rest and recovery", "depth over speed", "explaining ideas clearly", "one focused session",
  "how far they have come", "a hard topic they may be avoiding", "being ready for interviews", "building something real", "a bad day that still counts", "the reason behind the goal", "asking good questions", "finishing what is open",
];
export const TONES: Record<QuoteTone, string> = {
  steady: "calm and matter-of-fact", direct: "blunt but respectful", warm: "kind and encouraging", playful: "light, with dry humour",
};

const words = (s: string) => s.toLowerCase().match(/[\p{L}\d]+/gu) ?? [];
/** True when two messages open the same way or share most of their words. */
export function alike(a: string, b: string) {
  const x = words(a), y = words(b);
  if (x.slice(0, 3).join(" ") === y.slice(0, 3).join(" ")) return true;
  const p = new Set(x), q = new Set(y), shared = [...p].filter((w) => q.has(w)).length;
  return shared / (p.size + q.size - shared) > 0.55;
}
