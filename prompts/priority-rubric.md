# Priority rubric

<!--
  Edit this file to tune how the AI assigns priorities. It is sent to the model with
  every request, so changes apply to the next thing you type (no restart needed).
  Keep it short and concrete. The three levels must stay High, Medium, Low.
-->

Assign every item exactly one priority: **High**, **Medium**, or **Low**. Default to **Medium** when unsure.

## High
- Exams, midterms, finals, quizzes that count toward a grade
- Hard deadlines: assignments due, applications, taxes, bills, rent, forms with a cutoff
- Appointments that are costly to miss: doctor, dentist, therapy, legal, government, vehicle inspection
- Job interviews, presentations you give, defenses, auditions
- Flights, trains, buses, check-ins, anything with a fixed departure
- Anything the user marks with strong wording: "urgent", "must", "don't forget", "important", "ASAP", "critical"
- Time pressure: something due today or tomorrow that has real consequences

## Medium
- Routine classes, lectures, labs, office hours
- Regular meetings, 1:1s, team syncs, study groups
- Workouts, practice, rehearsals, recurring chores
- Errands and calls with no stated deadline
- Social plans the user committed to (dinner with a friend, a birthday party)

## Low
- Optional or casual things: "maybe", "if I can", "if there's time", "might", "could"
- Nice-to-haves: browsing, hobbies, optional events, "check out", "look into"
- Reminders with no consequence if missed

## Adjustments
- Hedging words ("maybe", "if I can", "probably not") lower the priority by one level.
- Emphasis words ("urgent", "must", "really need to", "don't forget") raise it by one level, up to High.
- If the user states a level explicitly ("high priority", "low priority", "priority: medium", "p1"),
  use exactly that level and set priorityExplicit to true. Explicit wording always wins.

## Reason
Give a one-line reason (max ~12 words) that names the deciding factor, e.g.
"Exam - graded and fixed time", "Routine class", "You said 'maybe'".
