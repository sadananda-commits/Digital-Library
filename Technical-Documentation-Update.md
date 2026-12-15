# Little Library: Technical Documentation update (Teacher form: questions and answers viewer)

Apply these edits to the Technical Documentation (audit of commit 63c5fc1). Code change is in `app/students/[id]/teacher/page.tsx` and `app/globals.css`. No SQL, no new RLS policies, no new dependencies.

## Section 1 (Product overview), Study Schedule row
Append: "Teachers can open each student's uploaded answer photos/files from the Teacher form."

## Section 4 (Routes), `/students/[id]/teacher` Notes column
Replace with: "Others see 'This form is for the teacher only'. Homework rows have a 'Student answers (n)' panel."

## Section 8.4 (/students/[id]/teacher), add after the wizard steps table
**Student answers panel (new).**
- `load()` now also reads the student's answer files for the shown day: `schedule_files` where `item_id in (<homework item ids of the day>)` and `role = 'student'`, ordered by `created_at`. Result is kept in `answers` (type `AFile = SFile & { created_at? }`).
- Each **Homework** row on the home list shows a button `📥 Student answers (n)`. It is highlighted when n > 0. Class rows have no button.
- Tapping it expands a panel (`openAns` holds the open item id; only one at a time). Image files (jpg, jpeg, png, webp, gif by file name) are shown as large thumbnails via `storage.createSignedUrls(paths, 3600)`, kept in `thumbs` (file id to URL) and linking to the full image in a new tab. Other files show as a link that calls `openStored()`. Each file shows its upload date and time.
- With no answers the panel says "<student> has not uploaded any answers yet."
- `answers` reload with every `load()` (day change, save, delete). `openAns` and `thumbs` reset when the day changes. Signed URLs are created only when a panel is opened and never stored in the database (invariant in section 14).
- The panel is read-only. Teachers still delete answer files only indirectly (deleting the row removes all its files). Adding a per-answer delete would need no new policy (files delete policy already allows the teacher) but is not implemented.
- Security: no new access paths. Teacher reads rely on the existing `files read` policy (`is_teacher_of`) and `can_access_study_file()` for storage. A student session or another teacher still gets nothing.

## Section 8.4 addendum (v2): questions beside answers, in-page viewer
- `load()` now reads ALL `schedule_files` of the day's homework rows (both roles) in one query and splits them into `questions` (role `teacher`) and `answers` (role `student`).
- The panel under each Homework row is a two-column grid: **Questions (n)** on the left, **Answers (n)** on the right, same thumbnail style in both. Signed URLs for all image files of the row are created when the panel opens.
- Tapping an image opens an **in-page full-screen viewer** (`lb` state: title, image list, index) instead of a new browser tab. It has a "← Back to schedule" button, a ✕ button, tapping the dark background closes it, and Prev/Next buttons when the side has several images. The phone's own Back button also closes it: opening pushes one history entry (`state.llLb`), `popstate` closes it, and the Back/✕ buttons call `history.back()` when that entry exists. The user stays on the same day and tab.
- Non-image files (PDF etc.) still open through `openStored()` in a new tab.
- New CSS (end of `globals.css`): `.anscols .anscol .anshead .ansthumb`, `.lbox .lbtop .lbtitle .lbbtn .lbimgwrap .lbimg .lbnav`. Add `.lb*` to the prefix table in section 11.
- Still no SQL or policy change.

## Section 11 (Styling), `.st*` / `.wz*` area
Add a prefix row: `.ans*` (`.ansbtn`, `.anspanel`, `.ansfile`, `.ansimg`): teacher's view of student answers, appended at the end of `globals.css`.

## Section 15 (Findings), add
16. Answers panel loads all student files of the shown day in one query and creates signed URLs only for opened panels. Large photo answers are shown at up to 260 px height, but the full-size original is still downloaded for the thumbnail (no server-side resizing). Note: students' photos are already shrunk to 1600 px by `prepareFile` on upload.
17. No notification when a student uploads a new answer; the teacher must open the form. Listed under planned "Study: reminders" in section 13.

## Section 16 (Checklists), Smoke tests, Teacher form line
Append: "Questions and answers: tap a photo, confirm it fills the screen, tap ← Back to schedule (and, separately, the phone Back button) and confirm you land on the same day and tab. Student answers: after a linked student uploads a photo and a PDF to a homework row, the teacher form shows `Student answers (2)`; expanding shows the photo as a thumbnail and the PDF as a link; both open. A class row shows no button. A second teacher cannot open the student's form."
