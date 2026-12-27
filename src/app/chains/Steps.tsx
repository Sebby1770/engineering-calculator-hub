import Link from 'next/link';
import ToolIcon from '@/components/ui/ToolIcon';
import { getCalculatorBySlug } from '@/data/calculators';
import type { EngineeringToolField } from '@/data/professionalCalculators';
import { formatEngineering, type EngineeringOutput } from '@/lib/engineeringCalculations';
import { chainHref, chainSources, type ChainRun, type ChainStep, type ChainValue } from '@/lib/chain';

export const title = (slug: string) => getCalculatorBySlug(slug)!.meta.shortTitle;
const number = (i: number) => String(i + 1).padStart(2, '0');
const show = (out: EngineeringOutput) => [out.value, out.unit].filter((v) => v !== undefined).join(' ');
type Plan = { steps: ChainStep[]; runs: ChainRun[] };
type Selection = Plan & { index: number; select: (index: number) => void };

function links(steps: ChainStep[], index: number) {
  return steps.flatMap(({ inputs }, i) =>
    Object.entries(inputs).flatMap(([id, value]) =>
      typeof value !== 'string' && value.step === index + 1 ? [{ output: value.output, i, id }] : [],
    ),
  );
}

function lead(steps: ChainStep[], runs: ChainRun[], index: number) {
  const outputs = runs[index].result?.outputs;
  const linked = links(steps, index)[0];
  return outputs?.find((o) => o.id === linked?.output) ?? outputs?.find((o) => o.emphasis) ?? outputs?.[0];
}

export function Flow({ steps, runs, index, select }: Selection) {
  return (
    <ol className="ch-flow">
      {steps.map(({ slug, inputs }, i) => {
        const output = lead(steps, runs, i);
        const sources = [
          ...new Set(
            Object.values(inputs).flatMap((value) => (typeof value === 'string' ? [] : [value.step])),
          ),
        ];
        return (
          <li key={i}>
            {i > 0 && (
              <div className="ch-path">
                {sources.length ? (
                  <>
                    <ToolIcon name="down" size={16} /> From step {sources.join(' + ')}
                  </>
                ) : (
                  'Independent step'
                )}
              </div>
            )}
            <button
              onClick={() => select(i)}
              aria-pressed={i === index}
              aria-controls="ch-editor"
              aria-label={`Step ${i + 1}, ${title(slug)}${output ? ', ' + show(output) : runs[i].blocked ? ', blocked' : ', check inputs'}`}
            >
              <span>{number(i)}</span>
              <span>
                <strong>{title(slug)}</strong>
                {output ? (
                  <span>
                    {output.label} <b>{show(output)}</b>
                  </span>
                ) : (
                  <span className="ch-error">{runs[i].blocked ? 'Blocked' : 'Check inputs'}</span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function Field({
  field,
  raw,
  run,
  previous,
  change,
  select,
}: {
  field: EngineeringToolField;
  raw: ChainValue;
  run: ChainRun;
  previous: ChainRun[];
  change: (value: ChainValue) => void;
  select: (i: number) => void;
}) {
  const sources = chainSources(previous, field);
  const linked = typeof raw !== 'string';
  const source = linked
    ? sources.find(({ link }) => link.step === raw.step && link.output === raw.output)
    : undefined;
  const id = 'ch-' + field.id;
  const options =
    field.options ??
    (field.id === 'count'
      ? Array.from({ length: 9 }, (_, i) => ({ value: i + 2, label: String(i + 2) }))
      : undefined);
  const issue = run.issues[field.id];
  const value = linked ? (source ? formatEngineering(source.value, 8) : '') : raw;
  const showUnits = field.unit && !field.label.endsWith(`(${field.unit})`);
  const props = { id, value, 'aria-invalid': !!issue, 'aria-describedby': issue ? id + '-issue' : undefined };
  return (
    <div className="ch-field">
      <label htmlFor={id}>{field.label}</label>
      {(sources.length > 0 || linked) && (
        <select
          aria-label={`Source for ${field.label}`}
          className="ch-source"
          data-linked={linked}
          value={linked ? (source ? sources.indexOf(source) : 'unavailable') : 'manual'}
          onChange={(event) => {
            const key = event.target.value;
            change(key === 'manual' ? String(source?.value ?? '') : sources[Number(key)].link);
          }}
        >
          <option value="manual">Manual input</option>
          {linked && !source && (
            <option value="unavailable" disabled>
              Step {raw.step} unavailable
            </option>
          )}
          {sources.map(({ link, output }, i) => (
            <option key={i} value={i}>
              Step {link.step} · {output.label} ({show(output)})
            </option>
          ))}
        </select>
      )}
      {options ? (
        <select {...props} onChange={(event) => change(event.target.value)}>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <div className="ch-input" data-linked={linked}>
          <input
            {...props}
            readOnly={linked}
            autoComplete="off"
            spellCheck={false}
            inputMode="decimal"
            maxLength={64}
            onChange={(event) => change(event.target.value)}
            title={linked ? String(source?.value ?? '') : field.help}
          />
          {showUnits && <span>{field.unit}</span>}
        </div>
      )}
      {linked && (
        <button className="ch-jump" onClick={() => select(raw.step - 1)}>
          <span>View step {raw.step}</span>
          {source && source.output.unit !== field.unit && (
            <>
              {' '}
              · {show(source.output)} → {field.unit}
            </>
          )}
        </button>
      )}
      {issue && (
        <span className="ch-error" id={id + '-issue'}>
          {issue}
        </span>
      )}
    </div>
  );
}

export function Editor({
  steps,
  runs,
  index,
  select,
  change,
  remove,
}: Selection & {
  change: (id: string, value: ChainValue) => void;
  remove: () => void;
}) {
  const step = steps[index];
  const run = runs[index];
  const next = links(steps, index);
  const output = lead(steps, runs, index);
  const previous = runs.slice(0, index);
  const wired = Object.values(step.inputs).filter((input) => typeof input !== 'string').length;
  return (
    <>
      <div className="ch-line ch-heading">
        <div>
          <div className="ch-label">
            Step {number(index)} / {steps.length} · {wired} linked {wired === 1 ? 'input' : 'inputs'}
          </div>
          <h2>{title(step.slug)}</h2>
        </div>
        {run.result && (
          <Link
            href={chainHref(step, run)}
            target="_blank"
            rel="noopener noreferrer"
            prefetch={false}
            className="ch-action"
          >
            Open calculator <ToolIcon name="diagonal" size={16} />
          </Link>
        )}
      </div>
      <div className="ch-panels">
        <div className="ch-fields">
          <h3>Inputs</h3>
          {run.fields.map((field) => (
            <Field
              key={field.id}
              field={field}
              raw={step.inputs[field.id]}
              run={run}
              previous={previous}
              change={(raw) => change(field.id, raw)}
              select={select}
            />
          ))}
          {steps.length > 1 &&
            (next.length ? (
              <p className="ch-note">
                To remove this step, disconnect its outputs in step{' '}
                {[...new Set(next.map(({ i }) => i + 1))].join(', ')}.
              </p>
            ) : (
              <button className="ch-action ch-error" onClick={remove}>
                Remove step
              </button>
            ))}
        </div>
        <div className="ch-results">
          {run.result && output ? (
            <>
              <div className="ch-readout" aria-live="polite">
                <h3>{output.label}</h3>
                <div>
                  {output.value} <span>{output.unit}</span>
                </div>
                {next.length > 0 && (
                  <div className="ch-feeds">
                    {next.map(({ i, id, output }) => (
                      <button key={i + id} onClick={() => select(i)}>
                        {run.result?.outputs.find((out) => out.id === output)?.label ?? 'Unavailable output'}{' '}
                        → {number(i)} · {runs[i].fields.find((field) => field.id === id)?.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <dl>
                {run.result.outputs
                  .filter((out) => out !== output)
                  .map((out) => (
                    <div key={out.id}>
                      <dt>{out.label}</dt>
                      <dd>{show(out)}</dd>
                    </div>
                  ))}
              </dl>
              <details key={index}>
                <summary>Show working</summary>
                <ol>
                  {run.result.steps.map((item, i) => (
                    <li key={i}>
                      <strong>{item.label}</strong>
                      <br />
                      {item.value}
                    </li>
                  ))}
                </ol>
              </details>
              {run.result.warning && (
                <p className="ch-warning">
                  <strong>Model notes</strong> {run.result.warning}
                </p>
              )}
            </>
          ) : (
            <div className="ch-stop" role="alert">
              <h3>{run.blocked ? 'Check linked input' : 'Check inputs'}</h3>
              <p>{run.error}</p>
              {next.length > 0 && <p>Dependent results are paused.</p>}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export function PrintChain({ steps, runs }: Plan) {
  return (
    <div className="ch-print">
      <h1>Calculator chain</h1>
      {steps.map(({ slug, inputs }, index) => {
        const run = runs[index];
        return (
          <section key={index}>
            <h2>
              {number(index)} · {title(slug)}
            </h2>
            <p>{run.result?.summary ?? run.error}</p>
            <h3>Inputs</h3>
            <dl>
              {run.fields.map((field) => {
                const raw = inputs[field.id];
                return (
                  <div key={field.id}>
                    <dt>
                      {field.label}{' '}
                      {typeof raw !== 'string' &&
                        `← step ${raw.step} · ${runs[raw.step - 1].result?.outputs.find((out) => out.id === raw.output)?.label}`}
                    </dt>
                    <dd>
                      {field.options?.find((o) => o.value === run.values[field.id])?.label ??
                        run.values[field.id]}{' '}
                      {field.unit}
                    </dd>
                  </div>
                );
              })}
            </dl>
            <h3>Results</h3>
            <dl>
              {run.result?.outputs.map((out) => (
                <div key={out.id}>
                  <dt>{out.label}</dt>
                  <dd>{show(out)}</dd>
                </div>
              ))}
            </dl>
            <p>{run.result?.warning}</p>
          </section>
        );
      })}
    </div>
  );
}
