import type { Metadata } from 'next';
import Link from 'next/link';
import RunBenchmark from './RunBenchmark';
import '../workbench/workbench.css';

export const metadata: Metadata = { title: 'Local performance test', robots: { index: false } };

export default function BenchmarkPage() {
  return (
    <div className="wb">
      <div className="hub-wrap wb-report">
        <Link href="/workbench">← Workbench</Link>
        <h1>Local performance test</h1>
        <p>
          Run 100 synthetic edits through ten linked gear and shaft pairs. Each pair feeds its output torque into
          the next pair. The display shows the final shaft response after all 20 steps.
        </p>
        <RunBenchmark />
        <h2>How to read this test</h2>
        <p>
          Each sample starts immediately before a change in input torque. It includes calculation, a synchronous
          update of the results below and two animation frames to allow a paint. The 95th fastest of 100 samples is
          p95. The proposed target is under 150 ms.
        </p>
        <p>
          Keep this tab visible. The result measures this test on your device. It does not measure network speed or
          the full workbench interface. No results leave this browser.
        </p>
      </div>
    </div>
  );
}
