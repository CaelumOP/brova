# Brova audit: slides, quizzes, code and security

27 December 2026 · version [866ed0c](https://github.com/caelumop/brova/commit/866ed0c)

Your Web Development final is on Tuesday 29 December, so its gaps come first. The lessons keep most of the slide text. But they leave out 15 of the doctor’s 24 answered questions, the numbered attack steps and most of the PHP code. [Section 1.1](#11-web-development-leaves-out-slides-your-final-can-ask-about) lists the slides to read yourself.

All five courses follow the text of the slides closely, but nothing in the repository protects that. The biggest loss is in Network Security, where 25 of the 34 numbered slide tables are missing or cut down.

This was a read-only audit of version [866ed0c](https://github.com/caelumop/brova/commit/866ed0c), and no project file was changed. I read the code, prompts, schemas, tests and design notes. I compared all 48 lessons with the slides uploaded to this project, and tested a local copy at phone size. I couldn’t open the live site, and I only skimmed the stylesheets.

## 1. Critical Issues

Six problems can cost you marks, or let a mistake reach the site without anyone noticing. None of them is a security hole. This is how each course holds up:

| Course | Slide text | Slide tables and pictures | Quiz questions that name their slide | Wrong options using words the lesson never uses |
| --- | --- | --- | --- | --- |
| CS3019 Algorithms | Kept | Three tables lost in Lecture 3, diagrams only as text | 7 of 243 | 7% |
| SEC3104 Risk Management | Kept | Kept, except one figure in Lecture 2 | 2 of 182 | 7% |
| SEC3204 Software Security | Kept | Kept | 0 of 245 | 7% |
| SEC3302 Network Security | Kept, often reworded | **25 of 34 tables missing or cut**, no pictures | 2 of 223 | 4% |
| SEC3205 Web Development | Kept, except most of the PHP code | **Six attack diagrams and both quiz tables missing**, most other tables kept | 54 of 147 | **52%** |

### 1.1 Web Development leaves out slides your final can ask about

All eight lessons (5 to 8 and 10 to 13) have their slides: 223 slides in six files. The lessons keep most of the text, but the doctor’s own questions suffered most. The slides give 24 questions with answers. 15 are missing, and the other nine became sorting exercises in changed words ([Lecture 8](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch08.json#L223), [Lecture 11](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch11.json#L53)).

Read these slides yourself before Tuesday, starting from the top. Lessons 10 and 12 are close to complete, so they aren’t in this list.

| Read these slides | What is on them | What the lesson does |
| --- | --- | --- |
| Lecture 7: **13, 23** | The doctor’s ten quiz scenarios: name the flaw and the one-line fix | None of the ten is there. Some of the ideas appear in its quiz in other words |
| Lecture 6: **39** | The doctor’s five quick-check questions with answers, and one challenge | None of the six is there |
| Lecture 8: **6, 22, 25, 29, 32, 36** | The numbered steps of SQL injection, each type of XSS, and CSRF | No steps, yet a [quiz hint](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch08.json#L374) says “Look at step 1” |
| Lecture 5: **12, 19, 21, 23, 24, 36** | PHP examples: tags, joining text, `if`, `switch`, loops, GET and POST | [Names them in words](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch05.json#L124), with one code block in the whole lesson. Only 2 of its 18 quiz questions ask what code prints |
| Lecture 7: **28** | The fix for each of four access-control flaws | [The flaws](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch07.json#L185) without the fixes |
| Lecture 7: **33** | Breach Detective: tag six clues, put them in order, then name the earliest fix | [Only the tagging](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch07.json#L214) |
| Lecture 7: **8, 18, 19, 26, 27** | Five of the ten “How to test for it” boxes | These five are missing |
| Lecture 6: **32, 35 to 38** | Trust boundaries, secrets, recovery, the eight-point checklist, and the case study’s repair plan | Most of it is missing. The case study is only [a code exercise](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch06.json#L235) |
| Lecture 11: **16, 17, 20** | Re-authentication, token rotation, origin validation, and how to justify an answer | These points are missing |
| Lecture 13: **27, 32** | A chart that jumps from about 3% to about 45%, and five discussion questions | [Asks about the jump](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch13.json#L27) without the numbers. [The discussion answers](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch13.json#L139) are Claude’s, with no label |

Count the slides from the start of each file, because Lecture 7 prints other numbers on its slides. Lectures 11 to 13 share one file.

Five lines in the lessons are wrong or unclear, so don’t learn them as they are:

- **Checking an ID.** [Lesson 5](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch05.json#L234) says to use `is_int()`, as the slide’s code does. The doctor’s note under slide 40 says that check is never true, because `$_GET` values are always strings. It suggests `is_numeric()` or `filter_var()`.
- **The artist loop.** [Lesson 5](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch05.json#L83) says it “prints `$artist1` through `$artist5`”. It prints their values: picasso, raphael, cezanne, rembrandt and giotto (slide 19).
- **“The user obeys the flow”.** [Lesson 10](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch10.json#L246) links it to examples 3 and 4. Slide 11 says example 3 only.
- **Per-page tokens.** [Lesson 7](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch07.json#L159) calls them an “optional extra defense”. Slide 21 lists them as one of the book’s five defenses, and says they block hijacking and fixation.
- **Two idea-map lines.** They make no sense: “SSRF abuses server-side URL fetches to reach XML / parser injection” in [lesson 11](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch11.json#L20-L24), and the last line in [lesson 13](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch13.json#L14).

The quizzes need care too:

- **Giveaway options.** 225 of the 431 wrong options (52%) use words found nowhere in the lesson, so the right answer often stands out. Your other courses have 4% to 7%. Examples are [“Only the date the laptop was purchased”](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch10.json#L839) and [“Ethernet, Wi-Fi, and fiber-optic cables”](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch11.json#L546).
- **Questions about slide numbers.** Nine questions depend on them, such as [“Why does slide 24 state that…”](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch12.json#L280). That tests the order of the slides, not the topic.
- **No mock exam for chapters 8 and 10 to 13.** The only one is [the midterm](https://github.com/caelumop/brova/blob/866ed0c/data/exams/sec3205-midterm-first-2026-27.json). Its questions 61 to 105 cover chapters 5 to 7, and the first 60 are on chapters 1 to 4.

To be fair, the rest is solid. All 80 slide numbers in these lessons are right, and so are the midterm’s 45 answers for chapters 5 to 7. [The practice page](https://caelumop.github.io/brova/study/practice?course=SEC3205) can mix quiz questions from all eight chapters.

### 1.2 Network Security lost 25 of its 34 numbered tables

Tables are easy to turn into exam questions, and these reached the lessons cut down or not at all. A table in bold is completely missing.

| Lecture | Table (slide) | What the lesson lost |
| --- | --- | --- |
| [2](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch02.json) | 2.2 (17) | The 168, 192 and 256-bit rows, and the exact search times |
| [3](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch03.json) | 3.1 (12) | Message, block and word sizes and number of steps, except for SHA-512 |
| [4](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch04.json) | 4.1 (8), 4.2 (11 to 13), **4.3 (17)** | The exact fields of the version 4 messages, reasons such as the clock check, and all six version 5 messages |
| [5](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch05.json) | 5.1 (12), **5.3 (26, 27)** | Seven of the ten 802.1X terms, and all nine NIST cloud guidelines |
| [6](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch06.json) | 6.1 (5), 6.2 (16), **6.3 (29)** | Every web threat with its consequence and countermeasure, the SSL message parameters, and every SSH algorithm |
| [7, part 1](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch07.json) | 7-1 (6), **7-2 (12)**, 7-3 (32), 7-4 (36), 7-5 (40), 7-7 (55) | What each OSI layer does, five switch attacks with their defenses (ARP poisoning appears nowhere), four of five filter features, and the explanations in the last three tables |
| [7, part 2](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch07.json) | 7.1 (14), 7.2 (19), 7.3 (30) | The term “coordination function”, four of the nine 802.11 services, and most key sizes and types |
| [9](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch09.json) | 9.2 (18), 9.3 (37), 9.4 (38) | The seven-row policy example, six of the 14 IKE payload types, and every algorithm in the IPsec suites |
| [11](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch11.json) | 11.1 (16), **11.2 (19)**, **11.3 (39)** | The model and intrusion type for each measure, all ten USTAT actions, and all observed password lengths |

The cause is the lesson format. It has no picture field, the checker [refuses image tags](https://github.com/caelumop/brova/blob/866ed0c/scripts/lib/validate-study.js#L15), and nothing lists the tables a lecture contains. One in three Network Security slides (145 of 427) is only a numbered figure or table, and the lessons show none of those pictures. [CS3019 Lecture 3](https://github.com/caelumop/brova/blob/866ed0c/data/study/cs3019/ch03.json) lost three tables the same way: the running times on slide 22, and both parts of the Big-O chart on slide 23. [SEC3104 Lecture 2](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3104/ch02.json) lost one figure, the risk management cycle on slide 19.

### 1.3 Nothing ties a lesson to its slides

This is the root cause of 1.1 and 1.2. A lecture becomes a lesson in five steps, and no step compares the two:

1. You upload the slides in a chat. No slide file has ever been committed to the repository.
2. A Claude session reads them with whatever tool it picks. The repository has no extraction script.
3. The session writes the lesson file directly. The only [prompt](https://github.com/caelumop/brova/blob/866ed0c/prompts/generate-exam.md) in the repository is for exams, not lessons.
4. The [checker](https://github.com/caelumop/brova/blob/866ed0c/scripts/lib/validate-study.js) tests structure only: fields, tags and links.
5. A merge publishes it.

This is what gets through today:

- **Changed terms.** Lecture 2, slide 5 says “Decipher (decrypt) - recovering ciphertext from plaintext”. That is a mistake on the slide, and [the lesson](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch02.json#L50) quietly teaches the correct direction. The same paragraph promises that “most exam questions in this chapter test these exact words”, which no slide says.
- **Reworded lists.** In a rough count, only 29% to 54% of short slide phrases appear word for word, depending on the course. For example, Lecture 10’s “Remote execution capability” became [“Remote execution”](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch10.json#L248).
- **Mixed sources.** Nothing separates slide text from speaker notes, hidden slides or added explanations. [“Mobile security strategy”](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch07.json#L654) comes entirely from a slide the lecturer had hidden. Seven places call slide content “the textbook’s” ([example](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch10.json#L103)), so you might skip it.
- **Outside facts.** Every term needs a [“Background” text](https://github.com/caelumop/brova/blob/866ed0c/data/study-schema.json#L72), which invites them. The ones I found are small, such as [“two Belgian cryptographers”](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch02.json#L1404), but none is labeled. Web Development also has [a server-settings exercise](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3205/ch10.json#L369) that is on no slide.
- **Silent reading failures.** One common PDF reader returns no text for slides 22 to 43 of Lecture 11. That lesson is complete, but no check would notice if it weren’t.
- **Loose question rules.** The exam prompt asks for [“original questions”](https://github.com/caelumop/brova/blob/866ed0c/prompts/generate-exam.md#L70-L71). It never says to use only the slides, keep their terms or name the slide.

### 1.4 “Shuffle options” can make an explanation point at the wrong answer

With [shuffling](https://github.com/caelumop/brova/blob/866ed0c/js/exam.js#L120-L131) on, an explanation that names a letter or a line no longer matches the screen. In [Chapter 10, question 15](https://github.com/caelumop/brova/blob/866ed0c/data/exams/sec3204-doctor-ch10.json#L204) of the doctor’s quiz, the right answer moved to D while the explanation still began with “B.”

- Eight of the doctor’s questions and three midterm questions ([example](https://github.com/caelumop/brova/blob/866ed0c/data/exams/sec3205-midterm-first-2026-27.json#L516)) have this problem. “All of the above” can also land at the top.
- The design notes [ruled out shuffling](https://github.com/caelumop/brova/blob/866ed0c/docs/designs/brova.md#L42) so that letters always match the file. [One later change](https://github.com/caelumop/brova/commit/614417e) added it anyway.
- It is off by default. Please keep it off until this is fixed.

### 1.5 Nothing is checked before a merge, and a new lecture can block the site

- **No checks before a merge.** The tests [run only after](https://github.com/caelumop/brova/blob/866ed0c/.github/workflows/deploy.yml#L3-L6) a change reaches `main`. All 20 pull requests had zero checks, and the last seven merged 7 to 21 seconds after opening. Your rule “merge once its checks pass” has no checks behind it.
- **No lock on `main`.** On 22 December, five changes went straight to it. [One of them](https://github.com/caelumop/brova/commit/614417e) touched 65 files.
- **A blocked deploy.** A new lecture is one file. A new course also needs a [settings entry](https://github.com/caelumop/brova/blob/866ed0c/data/config.json#L6-L16) and a line in the [exam prompt](https://github.com/caelumop/brova/blob/866ed0c/prompts/generate-exam.md#L20-L32). But any new course, or a lecture added to CS3019, SEC3204 or SEC3205, fails [a test](https://github.com/caelumop/brova/blob/866ed0c/tests/study.test.js#L164-L167) that lists the real chapters. The site then stops updating until someone edits that test.

To be fair, the tests do run before publishing, a failed build leaves the old site up, and all 32 deploys so far passed.

### 1.6 On a phone, offline study and the exam timer can fail

- **Offline.** The [first visit](https://github.com/caelumop/brova/blob/866ed0c/sw.js#L4-L36) saves no lessons. Each site update then [deletes](https://github.com/caelumop/brova/blob/866ed0c/sw.js#L45-L50) the lessons you had opened, and there were eight updates on 26 and 27 December. If [one file fails](https://github.com/caelumop/brova/blob/866ed0c/sw.js#L38-L43) during an update, the site won’t open offline at all.
- **Weak signal.** A saved lesson stayed blank for 45 seconds in my test, because the page [waits for the network](https://github.com/caelumop/brova/blob/866ed0c/sw.js#L52-L75) with no time limit.
- **Timer.** It [counts ticks](https://github.com/caelumop/brova/blob/866ed0c/js/exam.js#L273-L292) instead of reading the clock. After ten minutes with the phone asleep, a 30-minute timer still showed 29:56.

## 2. High-Leverage Improvements

These eleven changes give the most for the least work, because most of the pieces already exist in Brova. The best value comes first.

| Improvement | What you gain | Why it is cheap here |
| --- | --- | --- |
| Run the checks on every pull request, then protect `main` | A broken change is stopped before it is merged | All the checks exist. They need [one more trigger](https://github.com/caelumop/brova/blob/866ed0c/.github/workflows/deploy.yml#L3-L6) |
| Put a slide number on every section, table and question | You can check any answer in seconds. Today 65 of 1,040 lesson questions and 0 of 503 exam questions have one | The format has [one free-text source line](https://github.com/caelumop/brova/blob/866ed0c/data/study-schema.json#L14) per lesson. It needs a page number and a printed number, which differ in CS3019 Lectures 1, 2 and 9 |
| Keep one source file per lecture, and fail the build when a table or picture is not covered | This would have caught the 25 lost tables and the six attack diagrams | The build already refuses broken lessons, so this is one more rule |
| Show slide pictures inside lessons | Diagrams stop getting lost | The [exam page](https://github.com/caelumop/brova/blob/866ed0c/js/exam.js#L528-L531) already shows pictures |
| Send exam mistakes and the doctor’s questions into spaced review | The most exam-like questions come back until you know them | [Lesson answers](https://github.com/caelumop/brova/blob/866ed0c/study/study.js#L426) already do this. The exam page never calls it |
| Use the doctor’s question types in lessons | 34% of the doctor’s questions are matching, ordering, true or false, multi-select or open. All 1,040 lesson questions have one right option, and 42 of Network Security’s 223 only ask for a missing word | The [exam page](https://github.com/caelumop/brova/blob/866ed0c/js/exam.js#L120-L131) already handles every type. The [lesson format](https://github.com/caelumop/brova/blob/866ed0c/data/study-schema.json#L248) allows two |
| Make links land on the exact item | 67% of search results open the top of a page or a closed quiz instead ([exams](https://github.com/caelumop/brova/blob/866ed0c/scripts/lib/build-site.js#L86), [quizzes and terms](https://github.com/caelumop/brova/blob/866ed0c/scripts/lib/build-site.js#L137-L146)). No explanation links back to its lesson section | The search index already knows the question number |
| Limit the review round and save it | 374 due cards came as one page, 150 screens long. A reload reset the score to zero ([code](https://github.com/caelumop/brova/blob/866ed0c/study/practice.js#L188-L203)) | It needs a limit of about 20 cards and one saved list |
| Add a second lock against injected code | `study/` writes HTML in 37 places, and only the build’s own checks keep that safe. There is no Content-Security-Policy, and the [source scan](https://github.com/caelumop/brova/blob/866ed0c/scripts/lib/check-source.js#L62-L66) skips that folder | It needs one line per page, and a scan rule for `study/` |
| Make the links at the top of a lesson bigger | “All courses” is 17 px high and the lesson switcher 28 px, which is small for a thumb | Two [style rules](https://github.com/caelumop/brova/blob/866ed0c/study/study.css#L226-L247) |
| Store the doctor’s questions once | Each of the 199 sits in two files, and nothing keeps them equal | The build can join the nine chapter files |

For the third row, two public projects show the pattern. [MarkItDown](https://github.com/microsoft/markitdown) [marks each slide’s number, turns tables into text and keeps speaker notes](https://www.mintlify.com/microsoft/markitdown/formats/office-documents). [Docling](https://docling-project.github.io/docling/concepts/docling_document/) keeps the [page number and position](https://docling-project.github.io/docling/examples/visual_grounding) of every text, table and picture. I only read their public pages and installed nothing.

## 3. Do Not Carry Forward

A blueprint for other majors should leave out these 14 habits. Each one caused a problem in this audit or would cause one in another major.

| Habit in Brova | Where it shows | Rule for the blueprint |
| --- | --- | --- |
| The source is one line of free text | [Lesson format](https://github.com/caelumop/brova/blob/866ed0c/data/study-schema.json#L14) | Every section, table and question names its slide, and the build checks it |
| Slides, notes, hidden slides and extra explanation share one voice | [A hidden slide taught as normal](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch07.json#L654) | Label each part: slide, notes or extra |
| Every term must have a “Background” text | [Lesson format](https://github.com/caelumop/brova/blob/866ed0c/data/study-schema.json#L72) | Make it optional, and mark it “not from the slides” |
| Silent rewording and silent corrections | [Decipher](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3302/ch02.json#L50) | Keep the slide’s words and show a correction beside them, as [CS3019 did once](https://github.com/caelumop/brova/blob/866ed0c/data/study/cs3019/ch01.json#L527) |
| Content rules live in design notes and chats | [Three courses have a rule](https://github.com/caelumop/brova/blob/866ed0c/docs/designs/study.md#L155-L156). SEC3302 and SEC3205 have none | One lesson prompt for every course, with rules the build can test |
| Course facts inside the engine | [Growth table](https://github.com/caelumop/brova/blob/866ed0c/study/study.js#L239), [risk matrix](https://github.com/caelumop/brova/blob/866ed0c/study/study.js#L300-L308), [Master theorem examples](https://github.com/caelumop/brova/blob/866ed0c/study/study.js#L347-L352) | Tools read their data from the lesson file |
| One shape of course code, written in four places | [Settings](https://github.com/caelumop/brova/blob/866ed0c/data/config-schema.json#L30), [checker](https://github.com/caelumop/brova/blob/866ed0c/scripts/lib/validate-study.js#L13), [lesson page](https://github.com/caelumop/brova/blob/866ed0c/study/study.js#L7), [practice page](https://github.com/caelumop/brova/blob/866ed0c/study/practice.js#L6) | One pattern in one file. Codes such as MATH101 are refused today |
| Tests that list real courses and chapters | [Pinned lists](https://github.com/caelumop/brova/blob/866ed0c/tests/study.test.js#L164-L167) | Test the engine with sample data only |
| Diagrams retyped as shapes and coordinates | [Three figures](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3204/ch04.json#L225), 24 to 31 shapes each | Show the slide picture with a text description |
| Explanations that name a letter or a line | The prompt’s [own example](https://github.com/caelumop/brova/blob/866ed0c/prompts/generate-exam.md#L236) says “so option D is wrong” | Quote the option’s words, and let the build refuse letters |
| The same thing kept twice | The doctor’s questions, and the search code in [two](https://github.com/caelumop/brova/blob/866ed0c/js/common.js#L161-L309) [files](https://github.com/caelumop/brova/blob/866ed0c/study/core.js#L261-L377) | One original, and the build makes any copies |
| Design notes that no longer match the site | They still [say](https://github.com/caelumop/brova/blob/866ed0c/docs/designs/brova.md#L36-L43) there is no timer, no shuffling and no offline copy. All three exist | Change the notes in the same step as the code |
| A lecturer’s exact questions on a public site | The [public-site choice](https://github.com/caelumop/brova/blob/866ed0c/docs/designs/brova.md#L44) dates from 2 November. The doctor’s 199 questions and answers [came](https://github.com/caelumop/brova/commit/44aa768) on 27 December | Ask the lecturer first, or keep that set private |
| Account settings left at their defaults | Left out of this public copy | Check the GitHub privacy settings before the first commit |

## 4. What Already Works Well

The lesson writing and the strict build are the strongest parts, and the blueprint should keep them.

- **Faithful text.** Apart from the gaps in 1.1 and 1.2, I found no teaching slide missing from the 48 lessons. The outside facts I found are small, and all 101 slide numbers I could check are right.
- **Pictures done right in two courses.** SEC3104 and SEC3204 kept almost every table and diagram that exists only as a picture, such as the [context diagram](https://github.com/caelumop/brova/blob/866ed0c/data/study/sec3204/ch04.json#L225).
- **The doctor’s quiz is exact.** All 199 questions, options and answers match the doctor’s files. The 11 questions without an official answer say so. The only gap is Chapter 6, questions 8 and 9, where the explanation is Claude’s and isn’t marked.
- **Questions from the lecture, not trivia, in four courses.** I read about 80 at random. They test the lecture’s own definitions, lists and examples, with wrong options from the same lecture. All 4,536 wrong options say why they are wrong, and the right answer is the longest one only 15% of the time.
- **A strict build.** I tried to inject code into 26 different fields of a lesson, and it refused every one. A failed build can’t replace the live site.
- **A clean security base.** There are no secrets in the files or the history, and no known vulnerabilities. The three packages have [exact versions](https://github.com/caelumop/brova/blob/866ed0c/package.json), and pages load nothing from other sites.
- **Content is separate from the pages.** A lecture is one file, and the build makes the menus, the lists and the search from it.
- **Fast on a phone.** On slow 4G the main content appeared in 0.7 to 1.4 seconds, and pages weigh 121 to 368 KB. Lesson text is a comfortable 16 px. Every deploy [checks the layout](https://github.com/caelumop/brova/blob/866ed0c/.github/workflows/deploy.yml#L35-L38) of 221 pages at three phone widths.
- **Real active recall.** All 472 sections have a quick check and a recall question. [Spaced review](https://github.com/caelumop/brova/blob/866ed0c/study/core.js#L153-L206) brings mistakes back at once, and right answers after 1, 3, 7 and 14 days.

## 5. Prioritized Fix Plan

Fix 5 matters most now, because your Web Development final is on Tuesday. Do fixes 1 to 4 before your other exams. They protect your marks, and number 4 protects the site while the rest go in. Times are rough, and they are my own working time except where a step is yours.

| # | Fix | Solves | Main files | Rough time |
| --- | --- | --- | --- | --- |
| 1 | Keep the option order when an explanation names a letter or a line, and refuse new explanations like that | 1.4 | `js/exam.js`, `scripts/lib/validate-exams.js` | 15 min |
| 2 | Add the 25 Network Security tables, the three CS3019 tables and the SEC3104 figure, word for word from the slides | 1.2 | `data/study/sec3302/`, `data/study/cs3019/ch03.json`, `data/study/sec3104/ch02.json` | 45 min |
| 3 | Save every lesson for offline use, keep the old copy until the new one is complete, stop waiting on a weak signal, and make the timer read the clock | 1.6 | `sw.js`, `js/exam.js` | 45 min |
| 4 | Run the checks on every pull request, and stop the test from listing real chapters | 1.5 | `.github/workflows/`, `tests/study.test.js` | 15 min, then you protect `main` in GitHub (2 min) |
| 5 | Add the missing Web Development slides, and the doctor’s 15 questions word for word. Correct the five lines, then replace the giveaway options | 1.1 | `data/study/sec3205/` | 30 min for the missing parts, then 45 min for the options |
| 6 | Add slide numbers, source labels and links back to the lesson | 1.3 | `data/study-schema.json`, all lessons | 2 to 3 hours |
| 7 | Show the slide pictures in the lessons | 1.1, 1.2 | `data/study-schema.json`, `study/study.js` | 1.5 hours |
| 8 | Make search open the exact item, limit and save the review round, and add exam mistakes and the doctor’s questions to it | Section 2 | `scripts/lib/build-site.js`, `study/practice.js`, `js/exam.js` | 1 to 1.5 hours |
| 9 | Add matching, ordering, true or false and open questions to the lessons | Section 2 | `data/study-schema.json`, `study/` | 2 to 3 hours |
| 10 | Add the Content-Security-Policy, scan `study/`, and give the [publishing permission](https://github.com/caelumop/brova/blob/866ed0c/.github/workflows/deploy.yml#L8-L11) only to the publishing step | Section 2 | HTML pages, `scripts/lib/check-source.js`, `deploy.yml` | 20 min |
| 11 | Keep the doctor’s questions and the search code in one place each, mark the two explanations that are Claude’s, and update the design notes | Section 3 | `data/exams/`, `study/core.js`, `docs/designs/` | 1 hour |
| 12 | Build the blueprint: one source file per lecture, a coverage check, tools that read data, and any course code | 1.3, section 3 | New template | 4 to 6 hours |
| 13 | Give each chapter its original file as an unedited PDF. Some files are publisher slides, and none comes with permission to publish. So link them from a private folder, or host a file only after its doctor agrees in writing | Your idea, for later | Chapter pages | 30 min, once you choose where the files live |

Three decisions were made on 27 December 2026:

- **Semester date.** On 7 January 2027 the five current courses [move to the archive](https://github.com/caelumop/brova/blob/866ed0c/data/config.json#L4). Decision: keep that date.
- **The doctor’s questions.** Decision: all 199 stay as they are.
- **An account setting.** Left out of this public copy.

This report describes the site before any fix. This public copy leaves out personal details.
