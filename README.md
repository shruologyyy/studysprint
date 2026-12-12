# StudySprint: Smart Study Planner

A simple personal study tracker that runs in the browser. Students log their study sessions, and StudySprint turns those logs into a dashboard, a subject chart and smart alerts. These show where study time goes, which subject is weakest, which subject has been ignored, and how close they are to a weekly study-hours goal.

Built for the **IAIB 2026 Screening Round, BUILD: Education** (StudySprint problem statement).

**Live app:** https://shruologyyy.github.io/studysprint/
**Explanation video:** _add your unlisted YouTube / Google Drive link here_

No login, no sign-up, no server. All data stays in the browser (localStorage).

## Screenshots

**Laptop:** smart alerts, weekly totals, goal progress, weakest subject, chart and history

![StudySprint dashboard on a laptop](screenshots/dashboard.png)

**Phone:** the same app on a small screen

<img src="screenshots/phone.png" alt="StudySprint on a phone" width="320">

## What you log

| Field | Rules |
|---|---|
| Date | Required. Must be a real date and not in the future. |
| Subject | Required, up to 40 characters. "maths" and "Maths" count as the same subject. |
| Topic | Optional, up to 60 characters (for example "Algebra"). |
| Minutes studied | Required. A whole number above 0. One day can't add up to more than 1440 minutes. |
| Confidence | Required. A rating from 1 to 5. |

## The six required features

| # | Feature | How StudySprint does it |
|---|---|---|
| F1 | Add an entry | A form with inline error messages. It rejects blank fields, zero or negative minutes, decimals, future dates, dates that don't exist, and days with more than 24 hours logged. |
| F2 | Saved history | Every session is listed newest first and saved in `localStorage`, so it is still there after a refresh or after closing the browser. |
| F3 | Edit and delete | Every session has Edit and Delete buttons. The totals, chart, progress bar and alerts update straight away. |
| F4 | Filter or search | A search box (subject or topic), a subject filter and a from/to date range, all usable together, plus a "Clear filters" button. |
| F5 | Goal and dashboard | You set a weekly goal in hours. The dashboard shows hours in the last 7 days, a progress bar towards the goal, the weakest subject, a study streak, and a bar chart of study time per subject (last 7 days or all time). |
| F6 | Smart alerts | Messages that change with the data, for example: "You haven't studied Science for 4 days. Time to revise it!" and "You're 7 hours short of this week's target." |

### How the numbers are worked out

- **This week** means the last 7 days: today and the 6 days before it.
- **Total hours** is the sum of all sessions in that window.
- **Goal progress** is that total divided by the weekly goal, capped at 100%.
- **Weakest subject** is the subject with the lowest average confidence. If two subjects tie, the one with less study time is chosen. It is highlighted in orange in the chart.
- **Neglected subject alert** appears when a subject's last session was 3 or more days ago. It goes away as soon as a recent session for that subject is added.
- **Hours short alert** is the weekly goal minus the last-7-days total. Once the goal is reached, it turns into a "target reached" message.
- **Study streak** is the number of days in a row with at least one session, counting back from today (or from yesterday if nothing has been logged today yet).

## Bonus features

- **Focus timer:** 25 or 50 minute timer. "Log this time" fills the minutes into the form.
- **Exam countdown:** add an exam name and date to see the days left. An alert appears in the last 14 days.
- **Study streak:** shown on the dashboard, with a reminder alert to keep it going.
- **Extra alerts:** a low-confidence warning for the weakest subject.
- **Sample data:** one click loads fictional sessions so the app can be tried straight away.

## Run it locally

No build step and no install. Either:

- open `index.html` in a browser, or
- serve the folder: `python -m http.server 8000` and go to `http://localhost:8000`.

## Deploy (GitHub Pages)

1. Push these files to a public GitHub repository (with `index.html` in the root).
2. On GitHub, open **Settings → Pages**.
3. Under **Build and deployment**, choose **Deploy from a branch**, branch `main`, folder `/ (root)`, and save.
4. After a minute the app is live at `https://<your-username>.github.io/<repo-name>/`.

## Project structure

```
index.html   page layout and forms
style.css    styles (mobile first, responsive)
app.js       storage, validation, calculations, rendering
README.md    this file
```

## Tools and libraries used

- **HTML, CSS and plain JavaScript.** No frameworks and no external libraries. The chart is drawn with HTML and CSS.
- **Browser localStorage** for saving data.
- **Claude Code (Anthropic, Claude Opus 5.5 model):** AI coding assistant used to write and test the code.
- **GitHub and GitHub Pages:** code hosting and the live link.
- **Explanation video:** screen demo recorded with **Playwright** (Microsoft Edge). The voice-over is an AI voice from **Microsoft Edge text-to-speech** (edge-tts, Hindi "Madhur" voice), and it was edited with **FFmpeg**.

## Privacy

All data is stored only in the user's own browser. Nothing is sent anywhere. The sample data is fictional.

## What I would add next

- Export and import of data (CSV) to move between devices
- A weekly report that compares this week with last week
- Revision reminders spaced out over time for weak topics
- An AI study coach that gives suggestions from the dashboard data
