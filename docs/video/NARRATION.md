# Narration script

Read this in your own voice over `countersign-silent.mp4`. The film runs 1:57, under the two-minute limit. The script has 248 words, about 127 a minute. The video has no sound, and no voice was generated for it.

Start each part at the time shown. If you finish early, pause until the next part. `countersign.srt` holds the same words as subtitles. Adjust its times if your pace differs, then upload it with the video.

To add your recording, with the voice starting at 0:00:

```
ffmpeg -i countersign-silent.mp4 -i my-voice.wav -map 0:v -map 1:a -c:v copy -c:a aac -b:a 192k countersign.mp4
```

## 0:00 to 0:16: Why

On screen: The opening page with one waiting card.

> I once handed document work to teammates and didn't check closely. Basic layout errors turned up at submission. Now AI agents ask us to approve things all day. Do we really check?

32 words in 16 seconds.

## 0:16 to 0:37: The ticket and the late word check

On screen: The pointer moves over the white, yellow and pink sheets. A question is answered and Approve pressed. A dialog objects. The card is sent back.

> In this made-up kitchen, agents only propose. I see what I asked, what will change, and what's on record. I approve. Only now a word check speaks up: this goes to everyone, not just Friday's volunteers. I send it back.

40 words in 21 seconds.

## 0:37 to 0:53: Low risk

On screen: A request for a new shift lead makes a low-risk card. One click approves it, and it is undone.

> How closely I check depends on the risk: what a mistake costs, whether it can be undone, and signs of one. A new shift lead is low risk. One click, and I can still undo it.

36 words in 16 seconds.

## 0:53 to 1:08: High risk

On screen: A menu change with a condition makes a high-risk card. Approve opens only after all three lines are ticked.

> A dish without nuts is high risk. Approve stays shut until I've compared every line. No setting or agent can skip that. What can't be undone always gets this check.

30 words in 15 seconds.

## 1:08 to 1:21: The trial

On screen: The trial page and its table of tasks, then an example card. It is wrong, so it is sent back.

> The trial compares this with one question on every card, using project tasks: editing, sending, deleting. Some hide a mistake. There are no results yet, and I'll go first.

29 words in 13 seconds.

## 1:21 to 1:40: Does it help?

On screen: The simulation's verdict, then the table with its two measures.

> I set the test first: it fails if low-risk work gets no cheaper, or more high-risk mistakes get through. In simulation, it let fewer high-risk mistakes through than any rival, but low-risk rework cost more. So it fails, and the page says so.

43 words in 19 seconds.

## 1:40 to 1:57: The open agentic web

On screen: A second site asks for consent. Its opinion lands on the card, and the log shows that its check ran on its own address.

> With my permission, an agent from another site takes a look, and its check runs on its own page. This demo uses a scripted guide, not AI. Add your key, and a real model runs the same network.

38 words in 17 seconds.
