---
purpose: The one format every gate's test bank is written in, and the runner that plays a bank on NextGen's own local stack
read_when: Writing a gate's bank, adding something the runner can do, or running a bank
kind: living
verified: 2026-11-07 at e72a83d
---

# The test bank format

Each of the five capabilities passes a gate before it is called built (`docs/build-plan.md`,
section 4.3): the Rahat bar's task bank, requests' bank with no message sent to the wrong
person, documents' fidelity and access banks, and so on. Every gate writes its bank in one
format and plays it with one runner, on NextGen, the made-up school loaded into its own local
stack (`docs/operations.md`, "NextGen's own local stack"). A bank is a list of cases: a NextGen
person does or asks one thing, the way the app would, and what comes back is checked.

## A bank

A bank is a file of JSON Lines, one case per line, kept in `scripts/test-bank/banks/<name>.jsonl`
(or anywhere, named by its path). `sample.jsonl` is the first: who sees which children at
NextGen (parents, a grandparent, a teacher who is also a mother, the Principal, a teacher who
left), a Class teacher handed a Section in April, a teacher's groups, and one question for the
Rahat bar that waits until the bar is built.

| Field | What it holds |
| --- | --- |
| `id` | The case's own name in the bank (`sample-3`), unique in the file |
| `gate` | The gate it belongs to (`sample`, `tasks`, `requests`, `documents-access`) |
| `case` | What it checks, in a sentence a founder can read |
| `who` | The person, by their NextGen sign-in (`parent.twins@nextgen.test`) |
| `do` | The one thing they do or ask (below) |
| `pass` | The pass rule (below) |
| `expect` | What should come back, for the rules that compare |

`who` must be one of the people `school:signin` gave a sign-in (`scripts/nextgen/people.json`,
or the file `--people` names): the runner signs nobody else in, so a typo never makes a stray
account. A gate that needs another person adds them to the people file and runs `school:signin`
again.

### What a person does

| `do` | What the runner does, signed in as the person |
| --- | --- |
| `{"read": "<table>", "select": "<columns>", "where": {"<column>": <value>}}` | Reads a table through the API, as a screen does: the person's row security decides what comes back |
| `{"rpc": "<function>", "args": {…}, "select": "<columns>"}` | Calls one of the database functions the screens call (`parent_children_display`, `parent_child_results`) |

`show` names the column whose values are compared; with one column selected, that column is
used. Rahat's ids differ from one load to the next, so a bank never holds one: in `args` and
`where`, `"@school"` stands for NextGen's id and `"@me"` for the person's own place on its staff
(`{"read": "responsibility_assignments", "where": {"staff_id": "@me", "code": "class_teacher"}}`).
A read returns at most 1,000 rows (`max_rows` in `supabase/config.toml`), so a case that compares
values narrows with `where`; a count is asked of the database and is never cut short.

Each gate adds what its people do as its flow arrives: requests' gate adds sending one. A case
whose `do` the runner cannot do yet is listed as waiting, not failed, so a gate's bank can be
written before its screens exist. The Rahat bar's bank is the exception: asking needs Rahat's own
socket and a model, so its questions on NextGen are a list of the race's tasks
(`lib/agent/nextgen-bank.ts`) asked through the race's harness on NextGen's stack,
`npm run race:nextgen` (`docs/rahat-bar.md`, section 9), which signs NextGen's people in the same
way, and `sample.jsonl`'s question for the bar stays waiting.

### Pass rules

| `pass` | Passes when |
| --- | --- |
| `exactly` | The values that come back are exactly `expect`, in any order |
| `includes` | Every value in `expect` comes back (others may too) |
| `excludes` | No value in `expect` comes back |
| `count` | The number of rows is `expect` |
| `none` | Nothing comes back |
| `refused` | The request is refused (a permission error, not an empty answer) |

## Running a bank

```sh
npm run bank -- sample --stack ~/Desktop/Rahat-NextGen/stack
```

The runner reads NextGen's stack's address and keys from `supabase status` (it prints none of
the keys) and refuses any stack that is not NextGen's. Each person signs in once, by a six-digit
code the stack's Auth hands the runner directly, verified as the app's sign-in page verifies one;
no email is sent. The stack allows 30 such sign-ins in five minutes. It prints each case with
`PASSED`, `FAILED` or `WAITING` and what came back, then the tally, and exits with an error when a
case failed.
