# Carry a decision to another reviewer

Open **Project report** from Workspace, the [rover field trial](https://sebby1770.github.io/engineering-calculator-hub/report/?example=rover) or an exported project bundle. A decision is a downloadable copy of the project, the exact case chosen for each record and your review notes.

## Try the rover handoff

1. Open the rover example. Choose **Pinned 1** for **Rover supply cable** and keep **Saved** for **Pressure transducer**. One case still needs attention. The converter has only about 9 mV of headroom with the replacement cable.
2. Expand **Decision record** and select **Hold for evidence**. Enter a reviewer if useful. Record why the replacement needs a load test and which pack voltage and cable values the analysis assumes.
3. Choose **Download decision**. The saved file includes every record shown by the report, even if the **Needs attention** filter hides a passing case. Use **Print / PDF** for a first-page summary and supporting checks. The displayed checksum identifies the last downloaded or opened decision if its contents still match.
4. In a fresh browser, open **Project report → Open bundle or decision**. Select the downloaded JSON file. Verify the selected cases, notes and recalculated margins. Expand a plan and choose **Test ranges** to take its selected inputs to Design Lab.
5. Select **Pinned 1** on the transducer. The new selection is marked as an edited copy. **Restore saved decision** restores the most recently opened or downloaded choices and review text. A new download captures the current edits.

## Sharing and storage

Download your changes before leaving the report. The page keeps decision edits in memory. Opening a file needs no account and reads it in the browser. **Import as copy** saves the underlying bundle as a separate Workspace project with all its original inputs and alternatives. Keep the decision file to reopen the reviewer notes and selections. **Original bundle** downloads just the embedded project file.

The file includes the full project at report load time, its calculation records, history, disclosed reviews, saved plans and pinned alternatives, plus the new attribution and notes. Check the file before sharing. To limit the records or redact workbench reviews, use Workspace to export a smaller bundle, open that file in Project report and then record your decision. Redacting a review still leaves project notes and design inputs in the bundle.

## Reproduction and limits

The `engcalc.decision.v1` file carries the original bundle as text and a SHA-256 checksum over the review, creation time, selections, bundle, format and partial-record flag. Each choice references the source record by kind, ID and checksum. The index is zero-based. Zero selects the saved plan or workbench candidate. Subsequent indices select pinned alternatives or the workbench baseline.

Opening a decision checks the checksum, validates the embedded project and its records, and verifies the identity, order and bounds of every selected case. The models recompute the results. A changed or unsupported file leaves the displayed report intact. The digest detects accidental changes. Anyone able to rewrite the file can generate a new digest. Review names are self-reported.

The original bundle limit remains 2 MB with up to 32 plans and 32 reviews. A decision file can use up to 4.2 MB to accommodate escaped JSON. Reviewer names allow 120 characters. Notes and assumptions each allow 1,800. An unreadable-record warning from a local report travels with its decision file.

Cases run independently. A passing result or a decision marked **Ready for review** does not certify a design or establish that the cases work together.
