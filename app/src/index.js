import Web3 from "web3";
import artifact from "../../build/contracts/EventTickets.json";

var EXPECTED_CHAIN_ID = 1337;

var App = {
  web3: null,
  account: null,
  contract: null,
  busy: false,

  setStatus: function (message) {
    document.getElementById("status").textContent = message || "";
  },

  setBusy: function (busy, message) {
    App.busy = busy;
    var buttons = document.querySelectorAll("button");
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].id !== "connect") buttons[i].disabled = busy;
    }
    if (message) App.setStatus(message);
  },

  shortAddress: function (address) {
    if (!address) return "";
    return address.slice(0, 6) + "..." + address.slice(-4);
  },

  formatEth: function (wei) {
    var eth = App.web3.utils.fromWei(String(wei), "ether");
    var num = Number(eth);
    if (isNaN(num)) return eth + " ETH";
    return num.toLocaleString("fr-FR", { maximumFractionDigits: 4 }) + " ETH";
  },

  formatDate: function (unixSeconds) {
    return new Date(Number(unixSeconds) * 1000).toLocaleString("fr-FR");
  },

  errorText: function (error) {
    var message = (error && (error.reason || error.message)) || "Erreur inconnue";
    if (message.indexOf("User denied") !== -1 || message.indexOf("user rejected") !== -1) {
      return "Transaction refusée dans MetaMask.";
    }
    var revert = message.match(/revert (.+)/i);
    if (revert) return revert[1].split("\n")[0];
    return message.split("\n")[0];
  },

  useGanache: async function () {
    var chainIdHex = "0x539";
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: chainIdHex }],
      });
    } catch (error) {
      var missing = error && (error.code === 4902 || String(error.message || "").indexOf("Unrecognized chain") !== -1);
      if (!missing) throw error;
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [
          {
            chainId: chainIdHex,
            chainName: "Ganache",
            rpcUrls: ["http://127.0.0.1:7545"],
            nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
          },
        ],
      });
    }
  },

  connect: async function () {
    if (!window.ethereum) {
      App.setStatus("MetaMask n'est pas détecté. Installez l'extension, puis rechargez cette page.");
      return;
    }
    App.web3 = new Web3(window.ethereum);
    App.setStatus("Confirmez la connexion, puis le passage sur Ganache dans MetaMask.");
    await window.ethereum.request({ method: "eth_requestAccounts" });
    await App.useGanache();
    await App.start();
  },

  start: async function () {
    var chainHex = await window.ethereum.request({ method: "eth_chainId" });
    var chainId = parseInt(chainHex, 16);
    var networkEl = document.getElementById("network");

    if (chainId !== EXPECTED_CHAIN_ID) {
      networkEl.textContent = "Réseau : mauvais réseau (" + chainId + ")";
      App.setStatus(
        "Cliquez sur Utiliser Ganache et confirmez la fenêtre MetaMask. La liste des réseaux de test ne contient pas de bouton pour changer de réseau."
      );
      return;
    }
    networkEl.textContent = "Réseau : Ganache (chain ID 1337)";

    var accounts = await App.web3.eth.getAccounts();
    App.account = accounts[0];
    document.getElementById("account").textContent = "Compte : " + App.account;
    var balance = await App.web3.eth.getBalance(App.account);
    document.getElementById("balance").textContent = "Solde : " + App.formatEth(balance);

    var networkId = String(await App.web3.eth.net.getId());
    var deployed = artifact.networks[networkId];
    if (!deployed || !deployed.address) {
      App.setStatus(
        "Contrat introuvable sur le réseau " + networkId + ". Dans le dossier du projet, lancez : truffle migrate"
      );
      return;
    }

    App.contract = new App.web3.eth.Contract(artifact.abi, deployed.address);
    document.getElementById("contract-address").textContent = deployed.address;
    App.setStatus("Connecté. Vous pouvez créer un événement ou acheter un billet.");
    await App.refresh();
  },

  refresh: async function () {
    await App.renderEvents();
    await App.renderMyTickets();
    var balance = await App.web3.eth.getBalance(App.account);
    document.getElementById("balance").textContent = "Solde : " + App.formatEth(balance);
  },

  renderEvents: async function () {
    var container = document.getElementById("events");
    container.innerHTML = "";
    var count = Number(await App.contract.methods.getEventCount().call());
    if (!count) {
      container.appendChild(el("p", "empty", "Aucun événement pour le moment."));
      return;
    }

    for (var id = 1; id <= count; id++) {
      var ev = await App.contract.methods.getEvent(id).call();
      var remaining = Number(ev.totalTickets) - Number(ev.ticketsSold);
      var card = el("article", "card");
      var titleRow = el("div", "row");
      titleRow.appendChild(el("h3", null, ev.name));
      var badgeClass = remaining > 0 ? "badge" : "badge warn";
      titleRow.appendChild(el("span", badgeClass, remaining > 0 ? remaining + " restants" : "Complet"));
      card.appendChild(titleRow);
      card.appendChild(el("p", "meta", ev.location + " — " + App.formatDate(ev.date)));
      card.appendChild(el("p", "meta", "Prix : " + App.formatEth(ev.price) + " · Événement n° " + ev.id));
      card.appendChild(el("p", "meta", "Organisateur : " + App.shortAddress(ev.organizer)));

      var button = el("button", "good", remaining > 0 ? "Acheter" : "Complet");
      button.type = "button";
      button.disabled = remaining === 0 || App.busy;
      button.setAttribute("data-event-id", String(ev.id));
      button.setAttribute("data-price", String(ev.price));
      card.appendChild(button);
      container.appendChild(card);
    }
  },

  renderMyTickets: async function () {
    var container = document.getElementById("my-tickets");
    container.innerHTML = "";
    var ids = await App.contract.methods.getMyTicketIds().call({ from: App.account });
    if (!ids.length) {
      container.appendChild(el("p", "empty", "Ce compte n'a pas encore de billet."));
      return;
    }

    for (var i = 0; i < ids.length; i++) {
      var ticket = await App.contract.methods.tickets(ids[i]).call();
      var ev = await App.contract.methods.getEvent(ticket.eventId).call();
      var card = el("article", ticket.used ? "ticket used" : "ticket");
      card.appendChild(el("h3", null, "Billet n° " + ticket.id));
      card.appendChild(el("p", "meta", ev.name + " — " + ev.location));
      card.appendChild(el("p", "meta", App.formatDate(ev.date)));
      var badge = el("span", ticket.used ? "badge warn" : "badge", ticket.used ? "Déjà utilisé" : "Valide");
      card.appendChild(badge);
      container.appendChild(card);
    }
  },

  createEvent: async function (form) {
    if (App.busy || !App.contract) return;
    var name = document.getElementById("event-name").value.trim();
    var location = document.getElementById("event-location").value.trim();
    var dateValue = document.getElementById("event-date").value;
    var priceEth = document.getElementById("event-price").value;
    var supply = document.getElementById("event-supply").value;
    var date = Math.floor(new Date(dateValue).getTime() / 1000);

    if (!date || date * 1000 <= Date.now()) {
      App.setStatus("Choisissez une date dans le futur.");
      return;
    }

    App.setBusy(true, "Confirmez la création dans MetaMask...");
    try {
      var price = App.web3.utils.toWei(String(priceEth), "ether");
      var receipt = await App.contract.methods
        .createEvent(name, location, date, price, supply)
        .send({ from: App.account });
      var created = receipt.events && receipt.events.EventCreated
        ? receipt.events.EventCreated.returnValues.eventId
        : "";
      form.reset();
      document.getElementById("event-price").value = "0.05";
      document.getElementById("event-supply").value = "100";
      App.setStatus(
        created
          ? "Événement n° " + created + " créé. Le compte connecté en est l'organisateur."
          : "Événement créé. Le compte connecté en est l'organisateur."
      );
    } catch (error) {
      App.setStatus(App.errorText(error));
    }
    App.setBusy(false);
    await App.refresh();
  },

  buyTicket: async function (eventId, priceWei) {
    if (App.busy || !App.contract) return;
    App.setBusy(true, "Confirmez l'achat du billet dans MetaMask...");
    try {
      var receipt = await App.contract.methods.buyTicket(eventId).send({
        from: App.account,
        value: priceWei,
      });
      var ticketId = receipt.events && receipt.events.TicketBought
        ? receipt.events.TicketBought.returnValues.ticketId
        : "";
      App.setStatus(
        ticketId
          ? "Billet n° " + ticketId + " acheté pour l'événement n° " + eventId + "."
          : "Billet acheté pour l'événement n° " + eventId + "."
      );
    } catch (error) {
      App.setStatus(App.errorText(error));
    }
    App.setBusy(false);
    await App.refresh();
  },

  verifyTicket: async function () {
    if (!App.contract) return;
    var ticketId = document.getElementById("verify-id").value;
    var box = document.getElementById("verify-result");
    box.innerHTML = "";
    try {
      var result = await App.contract.methods.verifyTicket(ticketId).call();
      var kind = "bad";
      var title = "Billet inexistant — non authentique";
      if (result.authentic && result.valid) {
        kind = "ok";
        title = "Authentique et valide";
      } else if (result.authentic && result.used) {
        kind = "used";
        title = "Authentique, mais déjà utilisé";
      }

      var panel = el("div", "result " + kind);
      panel.appendChild(el("p", null, title));
      if (result.authentic) {
        var ev = await App.contract.methods.getEvent(result.eventId).call();
        panel.appendChild(el("p", null, "Événement : " + ev.name));
        panel.appendChild(el("p", null, "Titulaire : " + result.holder));
        panel.appendChild(el("p", null, "Comparez cette adresse avec le portefeuille du participant."));
      }
      box.appendChild(panel);
      App.setStatus("Vérification du billet n° " + ticketId + " terminée.");
    } catch (error) {
      App.setStatus(App.errorText(error));
    }
  },

  useTicket: async function () {
    if (App.busy || !App.contract) return;
    var ticketId = document.getElementById("use-id").value;
    App.setBusy(true, "Confirmez l'admission dans MetaMask...");
    try {
      await App.contract.methods.useTicket(ticketId).send({ from: App.account });
      App.setStatus("Billet n° " + ticketId + " marqué comme utilisé. Une seconde entrée sera refusée.");
      document.getElementById("verify-id").value = ticketId;
      App.setBusy(false);
      await App.refresh();
      await App.verifyTicket();
    } catch (error) {
      App.setBusy(false);
      App.setStatus(App.errorText(error));
    }
  },
};

function el(tag, className, text) {
  var node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = text;
  return node;
}

function bindForms() {
  document.getElementById("connect").addEventListener("click", function () {
    App.connect().catch(function (error) {
      App.setStatus(App.errorText(error));
    });
  });

  document.getElementById("create-form").addEventListener("submit", function (event) {
    event.preventDefault();
    App.createEvent(event.target);
  });

  document.getElementById("events").addEventListener("click", function (event) {
    var button = event.target;
    if (!button.getAttribute || !button.getAttribute("data-event-id")) return;
    App.buyTicket(button.getAttribute("data-event-id"), button.getAttribute("data-price"));
  });

  document.getElementById("verify-form").addEventListener("submit", function (event) {
    event.preventDefault();
    App.verifyTicket();
  });

  document.getElementById("use-form").addEventListener("submit", function (event) {
    event.preventDefault();
    App.useTicket();
  });
}

window.addEventListener("load", function () {
  bindForms();
  if (!window.ethereum) {
    App.setStatus("MetaMask n'est pas détecté. Installez l'extension, puis rechargez cette page.");
    return;
  }
  App.web3 = new Web3(window.ethereum);
  window.ethereum.on("accountsChanged", function () {
    window.location.reload();
  });
  window.ethereum.on("chainChanged", function () {
    window.location.reload();
  });
  window.ethereum
    .request({ method: "eth_accounts" })
    .then(function (accounts) {
      if (!accounts || !accounts.length) {
        App.setStatus("Cliquez sur Utiliser Ganache. MetaMask demandera d'utiliser ce réseau pour ce site.");
        return;
      }
      return App.start();
    })
    .catch(function () {
      App.setStatus("Cliquez sur Utiliser Ganache. MetaMask demandera d'utiliser ce réseau pour ce site.");
    });
});
