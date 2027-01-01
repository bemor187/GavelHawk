// Edge cases for the shared display helpers: timeLeft, money and gasCost.
module.exports = ({ test, assert, loadScripts }) => {
  const { GH } = loadScripts(["src/shared/cost.js"]);

  test("timeLeft: missing end", () => {
    assert.equal(GH.timeLeft(undefined), "—");
    assert.equal(GH.timeLeft(null), "—");
    assert.equal(GH.timeLeft(0), "—");
  });

  test("timeLeft: already ended", () => {
    assert.equal(GH.timeLeft(Date.now() - 1000), "Ended");
    assert.equal(GH.timeLeft(Date.now() - 86400e3), "Ended");
  });

  test("timeLeft: under an hour", () => {
    assert.equal(GH.timeLeft(Date.now() + 5 * 60e3 + 5000), "5m");
    assert.equal(GH.timeLeft(Date.now() + 45 * 60e3 + 5000), "45m");
  });

  test("timeLeft: hours", () => {
    assert.equal(GH.timeLeft(Date.now() + (2 * 60 + 30) * 60e3 + 5000), "2h 30m");
    assert.equal(GH.timeLeft(Date.now() + 60 * 60e3 + 5000), "1h 0m");
  });

  test("timeLeft: days", () => {
    assert.equal(GH.timeLeft(Date.now() + (2 * 1440 + 3 * 60 + 10) * 60e3 + 5000), "2d 3h");
  });

  test("money: US dollars", () => {
    assert.equal(GH.money(5500), "$5,500");
    assert.equal(GH.money(100, "USD"), "$100");
  });

  test("money: another currency shows its code", () => {
    assert.equal(GH.money(5500, "CAD"), "CAD 5,500");
  });

  test("money: zero", () => {
    assert.equal(GH.money(0), "$0");
    assert.equal(GH.money(0, "EUR"), "EUR 0");
  });

  test("money: missing values", () => {
    assert.equal(GH.money(null), "—");
    assert.equal(GH.money(undefined), "—");
    assert.equal(GH.money(NaN), "—");
    assert.equal(GH.money("abc"), "—");
  });

  test("gasCost: gas off when price is 0 or missing", () => {
    assert.equal(GH.gasCost(10, { gasPrice: 0, gasMpg: 25 }), null);
    assert.equal(GH.gasCost(10, { gasMpg: 25 }), null);
  });

  test("gasCost: missing miles", () => {
    assert.equal(GH.gasCost(undefined, { gasPrice: 4, gasMpg: 25 }), null);
    assert.equal(GH.gasCost(null, { gasPrice: 4, gasMpg: 25 }), null);
    assert.equal(GH.gasCost("far", { gasPrice: 4, gasMpg: 25 }), null);
  });

  test("gasCost: missing or zero mpg", () => {
    assert.equal(GH.gasCost(10, { gasPrice: 4 }), null);
    assert.equal(GH.gasCost(10, { gasPrice: 4, gasMpg: 0 }), null);
  });

  test("gasCost: one-way vs round trip", () => {
    const oneWay = GH.gasCost(10, { gasPrice: 4, gasMpg: 20, gasRoundTrip: false });
    assert.equal(oneWay.gas, 2);
    assert.equal(oneWay.tripMiles, 10);
    const roundTrip = GH.gasCost(10, { gasPrice: 4, gasMpg: 20 });
    assert.equal(roundTrip.gas, 4);
    assert.equal(roundTrip.tripMiles, 20);
    const explicitRound = GH.gasCost(10, { gasPrice: 4, gasMpg: 20, gasRoundTrip: true });
    assert.equal(explicitRound.gas, 4);
    assert.equal(explicitRound.tripMiles, 20);
  });
};
