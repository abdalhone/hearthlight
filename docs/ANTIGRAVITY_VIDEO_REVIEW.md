# Handoff to Antigravity: review the @adventurest0ries videos, then send the review back

Written for the agent working in the author's local copy of Hearthlight (Antigravity). The
Claude session that builds this game cannot open Instagram: its cloud machine is not allowed to
reach it, and reels play only for a signed-in viewer. You run on the author's computer, where
they are signed in. Please watch the videos there, write the review below, and send it back
through GitHub (last section). Change nothing else in the project.

## Why (the project, in one page)

Hearthlight is the author's browser RPG (this repository; it runs on a phone held upright or
sideways and on a computer). It already has:

- Characters with minds of their own: memory, trust, fear, grudges. You can talk to anyone in
  your own words; Claude writes their words, but the game decides what they do.
- Anyone adult can become your companion, if they choose to; people can refuse, flee, fight
  back, or turn on you.
- Combat with weaves (spells), a sword, bosses, killing and its consequences.

What the author wants next, inspired by the @adventurest0ries videos:

1. **Enemies that learn how you fight**, without any online AI: a goblin that notices your
   habits (what you open with, your combos, your timing, which way you roll) and dodges, blocks
   or punishes them, within what a goblin can do (no magic; dirty tricks, calling friends,
   running when hurt), fair enough to be outplayed.
2. **Friendship that has to be earned, and is sometimes impossible**: any character could become
   your friend, but some never will, because they want you dead; some only pretend.
3. **3D**, like the account's latest video, if it is worth the cost.

The review tells the builder what that account does, so the game can learn from its story and
style. It is for inspiration only: nothing of theirs (characters, names, art, music, story) goes
into the game.

## The task

1. Open https://www.instagram.com/adventurest0ries/ in the browser where the author is signed in.
   (Use that address; the link the author shared had a tracking tag on the end.)
2. Watch the videos, newest first: all of them if there are 15 or fewer, otherwise the newest 15
   plus the 5 most viewed. Watch the **latest video, the 3D one**, closely: twice, once for the
   story and once for how it is made.
3. Write the review (format below).
4. Take **up to 12 screenshots**: about 6 of the latest 3D video (its look, the camera, a fight,
   any on-screen words or menus) and a few that show the series' style in earlier videos. JPEG,
   at most 1280 px wide, each under 300 KB. They are reference for the builder only. Do **not**
   download, save or commit the videos themselves.

## The review: `docs/video_review/REVIEW.md`

Plain words. Say what you saw; where you are not sure, say so. Never invent a video, a caption
or a number.

**A. The account**
- Name, bio, number of posts and followers, when it started, how often it posts.
- In one paragraph: what the series is.

**B. Each video watched** (a table, newest first)
- Date, link, length, caption (short), views and comments if shown.
- What happens (3 to 6 sentences).
- How it is told: narrator or characters' voices, captions on screen, music, cuts, pace.
- Whether the audience takes part (votes, choices in the comments, "follow to…"), and how.

**C. The story across the series**
- Main characters: who they are, what they want, how they change.
- How one episode leads to the next; recurring hooks, cliffhangers, running jokes.
- Fights: who fights whom, how fights look, how they end.
- Friends and enemies: how characters become allies or turn on each other. Does anyone refuse
  friendship, lie, or betray? (This matters most for the game.)

**D. How it improved over time**
- What got better from the first videos to the latest: story, look, voices, length, pace,
  audience involvement. Name the video where each change first shows.
- Which videos seem to have done best (views, comments), and what they have in common.

**E. The latest video (3D) in detail**
- A shot-by-shot list: for each shot, what is on screen, how long, the camera (angle, distance,
  movement), and what is heard.
- The look: low-poly, voxel, cartoon or realistic; colours; lighting; how characters move; any
  game-like interface (health bars, menus, buttons).
- Does it look made in a game engine, an animation tool, or with AI video? Any clue (a
  watermark, a name in the caption)?
- What a game would need to look and feel like this, on a phone and a computer.

**F. Ten lessons for Hearthlight**
Ten short points, each "they do X → the game could do Y", about story, characters, fights,
friendship and enmity, pacing and look. Keep them about ideas and craft, not copying.

## Sending it back

1. Put the review at `docs/video_review/REVIEW.md` and the screenshots in
   `docs/video_review/frames/` (names like `latest-01-opening.jpg`).
2. Commit only those files, on a new branch `antigravity/video-review`, with the message
   "Video review of @adventurest0ries for the next game", and push the branch to GitHub
   (`origin`). Do not push to `main`; the builder merges it.
3. Do not change any other file. Never commit an API key, a password or a browser cookie.
4. Tell the author it is pushed. They will tell the Claude session, which reads it from GitHub.

If Instagram will not show the videos, write what you could see in `REVIEW.md`, say what stopped
you, and push that.
