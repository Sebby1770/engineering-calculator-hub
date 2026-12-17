import assert from 'node:assert/strict';

export default async function electricalFlow(page, base) {
  // Use a clean project so replay assertions cannot accidentally match a previous run.
  const browser = page.context().browser();
  const probe = await browser.newPage({ viewport: { width: 390, height: 900 } });
  probe.setDefaultTimeout(12000);
  const errors = [];
  probe.on('pageerror', (error) => errors.push(error.message));
  const calculator = probe.locator('#calculator');
  const openCalculator = async (path) => {
    await probe.goto(base + path);
    await calculator.locator('form[aria-busy="false"]').waitFor();
  };
  const button = (name) => calculator.getByRole('button', { name, exact: true });
  const field = (name) => calculator.getByRole('spinbutton', { name, exact: true });
  const result = (text) => calculator.getByRole('status').filter({ hasText: text }).waitFor();
  const checkWidth = async () => {
    assert.ok(await probe.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), probe.url());
  };
  try {
    await openCalculator('/voltage-divider-calculator/?mode=analyse&inputVoltage=12&r1Kohm=10&r2Kohm=5&loadEnabled=no&resistorTolerance=0&supplyTolerance=0');
    await button('Analyse divider').click();
    await result('loaded Vout = 4 V');
    assert.equal(await field('Load resistance').count(), 0);
    await button('Compare in a project').click();
    await field('Resistor R1').fill('5');
    await button('Analyse divider').click();
    const change = calculator.getByRole('row').filter({ hasText: /^Loaded output/ }).getByRole('cell');
    assert.deepEqual(await change.allTextContents(), ['4', '6', '+2']);
    await calculator.getByLabel('Why did you change this design?').fill('Test an equal divider.');
    await button('Save both runs').click();
    await calculator.getByRole('link', { name: 'Open', exact: true }).click();
    await probe.getByRole('link', { name: 'Replay comparison' }).click();
    await result('Both runs matched the saved comparison.');
    assert.deepEqual(await change.allTextContents(), ['4', '6', '+2']);
    await checkWidth();
    await button('Reset').click();
    await button('Find E24 pair').click();
    await result('R1 = 22 kΩ, R2 = 9.1 kΩ');
    await button('Analyse known values').click();
    assert.equal(await field('Resistor R2').inputValue(), '9.1');

    for (const [network, expected] of [['series', '600 Ω'], ['parallel', '54.545 Ω']]) {
      await openCalculator('/' + network + '-resistor-calculator/');
      await button('Calculate').click();
      await result('Equivalent resistance');
      await button('Compare in a project').click();
      await button('+ Add Resistor').click();
      await button('Calculate').click();
      await calculator.getByRole('alert').filter({ hasText: 'R3' }).waitFor();
      await field('R3').fill('300');
      await button('Calculate').click();
      await result(expected);
      await calculator.getByText('Scenario inputs', { exact: true }).click();
      const candidateInput = calculator.getByRole('row').filter({ hasText: 'R3' });
      assert.deepEqual(await candidateInput.getByRole('cell').allTextContents(), ['—', '300']);
      await button('Remove R2').click();
      assert.equal(await field('R2').inputValue(), '300');
      assert.equal(await button('Save both runs').count(), 0);
    }

    await probe.goto(base + '/verification/#power-calculator');
    const example = probe.locator('#power-calculator section').filter({ hasText: 'Braking torque' });
    await example.getByRole('link', { name: /Open with these inputs/ }).click();
    await field('Torque').waitFor();
    await button('Calculate').click();
    await result('P = -2500 W');
    await calculator.getByLabel('Formula', { exact: true }).selectOption({ label: 'P = V² / R' });
    await field('Resistance').fill('0');
    await button('Calculate').click();
    await calculator.getByRole('alert').filter({ hasText: 'nonzero' }).waitFor();
    assert.equal(await button('Save evidence').count(), 0);

    await openCalculator('/ohms-law-calculator/');
    await calculator.getByLabel('Solve for').selectOption({ label: 'Current (I)' });
    await field('Voltage (V)').fill('-12');
    await button('Calculate').click();
    await result('Current = -0.5 A');
    await openCalculator('/rc-time-constant-calculator/');
    await field('Capacitance (C)').fill('1e-7');
    await button('Calculate').click();
    await result('τ = 0.001 s');
    await checkWidth();
    assert.deepEqual(errors, []);
    return 'Checked six electrical tools, reference links and comparison replay';
  } finally {
    await probe.close();
  }
}
