const EventTickets = artifacts.require("EventTickets");

const PRICE = web3.utils.toWei("0.05", "ether");

async function assertReverts(promise, expected) {
  try {
    await promise;
  } catch (error) {
    const message = (error && (error.reason || error.message)) || "";
    assert.include(message, expected);
    return;
  }
  assert.fail("La transaction aurait du etre rejetee");
}

contract("EventTickets", (accounts) => {
  const organizer = accounts[0];
  const buyer = accounts[1];
  const other = accounts[2];

  let tickets;

  function futureDate() {
    return Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7;
  }

  beforeEach(async () => {
    tickets = await EventTickets.new();
  });

  async function createSample() {
    await tickets.createEvent(
      "Concert de jazz",
      "Theatre municipal",
      futureDate(),
      PRICE,
      2,
      { from: organizer }
    );
  }

  it("cree et enregistre un evenement", async () => {
    await createSample();

    const count = await tickets.getEventCount();
    const ev = await tickets.getEvent(1);

    assert.equal(count.toString(), "1");
    assert.equal(ev.name, "Concert de jazz");
    assert.equal(ev.location, "Theatre municipal");
    assert.equal(ev.organizer, organizer);
    assert.equal(ev.price.toString(), PRICE);
    assert.equal(ev.totalTickets.toString(), "2");
    assert.equal(ev.ticketsSold.toString(), "0");
  });

  it("refuse un nom vide ou une date passee", async () => {
    await assertReverts(
      tickets.createEvent("", "Theatre municipal", futureDate(), PRICE, 2, { from: organizer }),
      "Nom invalide"
    );
    await assertReverts(
      tickets.createEvent("Concert", "Theatre municipal", 1, PRICE, 2, { from: organizer }),
      "Date future requise"
    );
  });

  it("emet un billet au participant et verse le prix a l'organisateur", async () => {
    await createSample();
    const before = web3.utils.toBN(await web3.eth.getBalance(organizer));

    const tx = await tickets.buyTicket(1, { from: buyer, value: PRICE });
    const ticketId = tx.logs[0].args.ticketId.toString();

    const after = web3.utils.toBN(await web3.eth.getBalance(organizer));
    const ev = await tickets.getEvent(1);
    const mine = await tickets.getMyTicketIds({ from: buyer });

    assert.equal(ticketId, "1");
    assert.equal(tx.logs[0].event, "TicketBought");
    assert.equal(tx.logs[0].args.holder, buyer);
    assert.equal(after.sub(before).toString(), PRICE);
    assert.equal(ev.ticketsSold.toString(), "1");
    assert.equal(mine.length, 1);
    assert.equal(mine[0].toString(), "1");
  });

  it("accepte un billet gratuit", async () => {
    await tickets.createEvent("Portes ouvertes", "Campus", futureDate(), 0, 10, { from: organizer });
    await tickets.buyTicket(1, { from: buyer, value: 0 });

    const result = await tickets.verifyTicket(1);
    assert.equal(result.authentic, true);
    assert.equal(result.valid, true);
    assert.equal(result.holder, buyer);
  });

  it("refuse un mauvais montant et bloque la vente quand c'est complet", async () => {
    await createSample();

    await assertReverts(
      tickets.buyTicket(1, { from: buyer, value: 1 }),
      "Montant incorrect"
    );

    await tickets.buyTicket(1, { from: buyer, value: PRICE });
    await tickets.buyTicket(1, { from: other, value: PRICE });
    await assertReverts(
      tickets.buyTicket(1, { from: accounts[3], value: PRICE }),
      "Complet"
    );
  });

  it("verifie l'authenticite d'un billet valide et d'un billet inconnu", async () => {
    await createSample();
    await tickets.buyTicket(1, { from: buyer, value: PRICE });

    const valid = await tickets.verifyTicket(1);
    assert.equal(valid.authentic, true);
    assert.equal(valid.valid, true);
    assert.equal(valid.used, false);
    assert.equal(valid.eventId.toString(), "1");
    assert.equal(valid.holder, buyer);
    assert.equal(valid.status, "Valide");

    const unknown = await tickets.verifyTicket(99);
    assert.equal(unknown.authentic, false);
    assert.equal(unknown.valid, false);
    assert.equal(unknown.status, "Billet inexistant");
  });

  it("marque le billet comme utilise et empeche une seconde utilisation", async () => {
    await createSample();
    await tickets.buyTicket(1, { from: buyer, value: PRICE });

    const tx = await tickets.useTicket(1, { from: organizer });
    assert.equal(tx.logs[0].event, "TicketUsed");

    const used = await tickets.verifyTicket(1);
    assert.equal(used.authentic, true);
    assert.equal(used.valid, false);
    assert.equal(used.used, true);
    assert.equal(used.status, "Deja utilise");

    await assertReverts(
      tickets.useTicket(1, { from: organizer }),
      "Deja utilise"
    );
  });

  it("reserve l'admission a l'organisateur de l'evenement", async () => {
    await createSample();
    await tickets.buyTicket(1, { from: buyer, value: PRICE });

    await assertReverts(
      tickets.useTicket(1, { from: buyer }),
      "Reserve a l'organisateur"
    );
    await assertReverts(
      tickets.useTicket(1, { from: other }),
      "Reserve a l'organisateur"
    );

    const stillValid = await tickets.verifyTicket(1);
    assert.equal(stillValid.valid, true);
    assert.equal(stillValid.used, false);
  });
});
