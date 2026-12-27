# ReleaseCheck

A checklist tool that helps developers track what is left to do before a software release is out.

## Language

**Release**:
A named version of software due to ship at a specific date and time, tracked against the fixed list of Steps.
_Avoid_: Version, deployment, project

**Step**:
One of the fixed checks every Release goes through, identical for all Releases. Within a Release it is either completed or not completed.
_Avoid_: Task, todo, item

**Status**:
How far along a Release is, derived only from its Steps: Planned, Ongoing or Done. Nobody sets it directly, and it can move backwards.
_Avoid_: State, phase, progress

**Planned**:
The Status of a Release with no completed Steps.
_Avoid_: Pending, not started

**Ongoing**:
The Status of a Release with at least one completed Step, but not all of them.
_Avoid_: In progress, active

**Done**:
The Status of a Release with every Step completed. Such a Release stays editable, and un-completing a Step makes it Ongoing again.
_Avoid_: Complete, closed, shipped

**Additional info**:
Optional free text attached to a Release for anything the Steps do not cover.
_Avoid_: Notes, remarks, description, comments

**Deleted release**:
A Release a user has removed. It no longer appears anywhere in the tool and cannot be opened or changed, but its record is kept.
_Avoid_: Archived, hidden, inactive
