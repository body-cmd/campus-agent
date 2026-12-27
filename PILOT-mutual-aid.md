# Mutual-aid board (pilot, all schools since Day 186)

(Kept at the repository root on purpose: `docs/*.md` is ingested into the GDUT retrieval corpus, and this note is not school information.)

Status: feature pilot only. Not cleared for public opening, see "Blockers" below.

Day 186: every school in the registry has its own section (same component, after the official links on each school page).
Anyone can read any section or the all-schools stream; a signed-in member can post to any school. One review queue
covers all schools and can be filtered by school.

## What it is
A per-school board at the bottom of every `/campus/<school>` page. Code: `app/mutual_aid.py` (API under `/api/aid/gdut`),
`static/gdut-aid.js` (page), tables `aid_posts`, `aid_reviews`, `aid_reports` in `app/schema.sql`.
It is separate from the older post-then-report forum on `/campus` (`app/community.py`), which is unchanged.

## Rules enforced on the server
| Rule | Value |
|---|---|
| Categories | 校园求助, 学习交流, 校园经验, 活动信息 |
| Fields | category, campus, title (1-40), body (1-800), valid for 7/14/30/60/90 days |
| Visibility | every new post is `pending`; public only after a moderator approves; expired posts drop out |
| Daily cap | accounts with fewer than 3 approved posts: 2 per rolling 24 h; others: 5. Counted across ALL schools together |
| Cooldown | 60 s between two submissions of one account, across all schools |
| Duplicates | same normalised title+body within 24 h is refused, even for a different school |
| Contact details | phone numbers, 微信/vx/wx, QQ, e-mail, "电话: 数字" -> flag `contact` |
| Risk words | 刷单, 校园贷, 网贷, 套路贷, 套现, 返利, 代写, 代考, 替考, 枪手, 泄题, 买答案, 卖答案, 高薪日结, 博彩, 二维码, 扫码 -> flag `risk_word` |
| Flagged posts | listed first in the queue; approving needs the moderator to tick "已人工核对" |
| Links | only `https://` on the target school's registry hosts (taken from `app/schools_*.json`, never typed in by hand, `www.` dropped, subdomains allowed) or `gov.cn`; other links, bare domains, markup, images are refused |
| Reports | one per account per post; not on own post, samples or unpublished posts; 3 distinct reporters send the post back to review |
| Moderators | rows in `campus_moderators`: school `*` reviews every school, a school id only that school; cannot review own posts; every action is written to `aid_reviews` |

Grant a moderator on the host: `python -m app.moderators grant '*' <username>` (all schools) or `grant gdut <username>`.

Example posts exist only for GDUT; all other sections start empty. Campus choices exist only for GDUT.

## Not built on purpose
School-email verification: the account table has only username and password, so there is nothing to attach a
"已验证学校邮箱" badge to. It is not a posting requirement.

## Blockers before public opening
1. Persistence. `render.yaml` still sets `CAMPUS_DB_PATH=/tmp/campus.sqlite3` (free plan, ephemeral).
   If the live service has no persistent disk, accounts, posts and the review log are lost on restart or redeploy.
   The live environment variables could not be read from the repository, so this is unconfirmed.
2. Real-name / filing requirements, terms of use, privacy policy, community rules, and moderator staffing.
