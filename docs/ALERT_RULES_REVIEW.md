# Needs attention: rules to review

For doctors, physiotherapists and other professionals who can check these rules.

The **Needs attention** section of FrailtyMap points out lasting changes in what an older adult
records about each day. It counts answers. It does not diagnose, give a score or predict anything,
and it uses no artificial intelligence.

**Nobody with medical training has approved these numbers yet.** They were chosen so that one or two
unusual days do not raise an alert. The app tells people this until every rule is approved.

## How a rule works

1. **Recent days:** the last 7 days, including today.
2. **Usual days:** the 28 days before that. "Usual" is the person's own middle answer. People are
   never compared with each other or with a medical standard.
3. An area is listed when at least 5 recent days were recorded **and** at least 80% of them are
   - **changed:** all worse than usual, with at least 10 usual days recorded, or
   - **low:** at a fixed answer or worse, whatever is usual.
4. With fewer days, the app says "Not enough check-ins to tell yet". It never says that all is well.

An alert closes by itself when the answers go back to usual. After somebody marks it as dealt with, it
stays closed unless the answers get worse still or return to usual and change again.

## The rules

| Area | Question | Listed when |
|---|---|---|
| Walking | How long did you walk today? | Changed: shorter |
| Balance | How steady did you feel while walking today? | Changed: less steady |
| Daily movement | How much time did you spend moving around today? | Changed: less |
| Everyday tasks | How easily could you complete everyday tasks? | Changed: more help |
| Tiredness | How tired did you feel today? | Changed: more tired. Or low: "Very tired" |
| Appetite | How was your appetite today? | Low: "Less than usual" or worse |
| Proper meals | How many proper meals did you eat today? | Changed: fewer |
| Times awake | How many times did you wake up during the night? | Changed: more often |
| Water | How many glasses of water did you drink today? | Changed: less |
| Mood | How was your mood today? | Low: "Lonely" or "Dull" |
| Time with others | Did you talk to or spend time with other people today? | Low: "Not at all" |

Appetite is not compared with usual, because the question already asks about usual.

## Suggested next steps shown in the app

| Area | A caregiver reads | The person reads |
|---|---|---|
| Walking | Ask how walking feels at the moment. If this carries on, mention it to a doctor or physiotherapist. | Think about what has made walking harder lately. If this carries on, mention it to your doctor or physiotherapist. |
| Balance | Check that paths at home are clear and well lit, and mention it to a doctor or physiotherapist. | Keep the paths at home clear and well lit, and mention it to your doctor or physiotherapist. |
| Daily movement | Ask if something is making it harder to move about, and look for a small activity to do together. | Look for a small activity you enjoy, and tell someone if something is making it harder to move about. |
| Everyday tasks | Ask which tasks need help. If this carries on, mention it to a doctor or physiotherapist. | Tell someone you trust which tasks are harder. If this carries on, mention it to your doctor or physiotherapist. |
| Tiredness | Ask about rest and how the days have been. If this carries on, mention it to a doctor. | Take time to rest, and tell someone how your days have been. If this carries on, mention it to your doctor. |
| Appetite | Ask which foods sound good and try eating together. If this carries on, mention it to a doctor. | Choose foods you enjoy, and eat with someone if you can. If this carries on, mention it to your doctor. |
| Proper meals | Ask if cooking or shopping has been difficult. If this carries on, mention it to a doctor. | Tell someone if cooking or shopping has been difficult. If this carries on, mention it to your doctor. |
| Times awake | Look at the reasons given for waking. If this carries on, mention it to a doctor. | Look back at what woke you up. If this carries on, mention it to your doctor. |
| Water | Keep water within reach and offer a drink with meals, unless a doctor has asked to limit fluids. | Keep water within reach and have a drink with meals, unless your doctor has asked you to limit fluids. |
| Mood | A phone call, a visit or a shared activity may help. If this carries on, mention it to a doctor. | A phone call, a visit or something you enjoy may help. If this carries on, talk to someone you trust or your doctor. |
| Time with others | Plan a call or a visit, or ask a neighbour or friend to drop in. | Call someone you like, or ask a friend or neighbour to drop in. |

## Questions for the reviewer

1. Are 7 recent days and 28 usual days the right lengths? Should any area react sooner?
2. Are 5 recorded days and 80% of them the right minimum?
3. Should any answer lead to an alert **on the same day**, such as needing complete help with
   everyday tasks? No rule does this today.
4. Is it right to list "Lonely" and "Dull" together under Mood?
5. Are the suggested next steps suitable and safe?
6. Is an important area missing, such as weight, pain or falls?

## Changing a rule

Each rule is one row in the `alert_rules` table. Edit it in Supabase's **Table Editor**. The next check
uses the new numbers.

| Column | Meaning |
|---|---|
| `recent_days`, `usual_days` | Length of the two periods |
| `min_recent`, `min_usual` | Recorded days needed in each |
| `min_share` | Share of recent days that must agree. 0.8 means 80% |
| `compare_usual` | Whether to look for a change from usual |
| `level_value` | The answer number that counts as low by itself. Empty means never |
| `change_message`, `level_message` | What is shown when the area is listed |
| `suggestion`, `own_suggestion` | The next step, worded for a caregiver and for the person |
| `is_active` | `false` switches a rule off |
| `review_status` | Set to `approved` after checking. The notice in the app goes away once all rules are approved |

## Sign-off

| Area | Checked by | Date | Changes needed |
|---|---|---|---|
| Lengths and minimums | | | |
| Walking, balance, movement, everyday tasks | | | |
| Tiredness, appetite, meals, sleep, water | | | |
| Mood, time with others | | | |
| Suggested next steps | | | |
