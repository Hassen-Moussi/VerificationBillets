// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

/// @title Billets d'evenements sur la blockchain
/// @notice Chaque billet a un identifiant unique. verifyTicket lit son statut,
///         useTicket empeche une seconde utilisation.
contract EventTickets {
    struct EventItem {
        uint id;
        address organizer;
        string name;
        string location;
        uint date;
        uint price;
        uint totalTickets;
        uint ticketsSold;
        bool exists;
    }

    struct Ticket {
        uint id;
        uint eventId;
        address holder;
        bool used;
        bool exists;
    }

    uint public nextEventId = 1;
    uint public nextTicketId = 1;

    mapping(uint => EventItem) public eventsById;
    mapping(uint => Ticket) public tickets;
    mapping(address => uint[]) private ticketIdsByHolder;
    mapping(uint => uint[]) private ticketIdsByEvent;

    event EventCreated(
        uint indexed eventId,
        address indexed organizer,
        string name,
        uint date,
        uint price,
        uint totalTickets
    );

    event TicketBought(
        uint indexed ticketId,
        uint indexed eventId,
        address indexed holder
    );

    event TicketUsed(
        uint indexed ticketId,
        uint indexed eventId,
        address indexed holder
    );

    /// @notice Cree et enregistre un evenement. L'appelant devient l'organisateur.
    function createEvent(
        string memory name,
        string memory location,
        uint date,
        uint price,
        uint totalTickets
    ) public returns (uint eventId) {
        require(bytes(name).length > 0 && bytes(name).length <= 100, "Nom invalide");
        require(bytes(location).length > 0 && bytes(location).length <= 100, "Lieu invalide");
        require(date > block.timestamp, "Date future requise");
        require(totalTickets > 0 && totalTickets <= 10000, "Nombre de billets invalide");

        eventId = nextEventId;
        nextEventId += 1;

        eventsById[eventId] = EventItem({
            id: eventId,
            organizer: msg.sender,
            name: name,
            location: location,
            date: date,
            price: price,
            totalTickets: totalTickets,
            ticketsSold: 0,
            exists: true
        });

        emit EventCreated(eventId, msg.sender, name, date, price, totalTickets);
    }

    /// @notice Emet un billet numerique pour le participant qui paie (msg.sender).
    function buyTicket(uint eventId) public payable returns (uint ticketId) {
        EventItem storage ev = eventsById[eventId];
        require(ev.exists, "Evenement introuvable");
        require(block.timestamp < ev.date, "Evenement passe");
        require(ev.ticketsSold < ev.totalTickets, "Complet");
        require(msg.value == ev.price, "Montant incorrect");

        ticketId = nextTicketId;
        nextTicketId += 1;
        ev.ticketsSold += 1;

        tickets[ticketId] = Ticket({
            id: ticketId,
            eventId: eventId,
            holder: msg.sender,
            used: false,
            exists: true
        });
        ticketIdsByHolder[msg.sender].push(ticketId);
        ticketIdsByEvent[eventId].push(ticketId);

        if (msg.value > 0) {
            payable(ev.organizer).transfer(msg.value);
        }

        emit TicketBought(ticketId, eventId, msg.sender);
    }

    /// @notice Verifie l'authenticite et la validite d'un billet sans le modifier.
    /// @return authentic vrai si le billet a bien ete emis
    /// @return valid vrai si le billet est authentique et pas encore utilise
    function verifyTicket(uint ticketId)
        public
        view
        returns (
            bool authentic,
            bool valid,
            bool used,
            uint eventId,
            address holder,
            string memory status
        )
    {
        Ticket storage ticket = tickets[ticketId];
        if (!ticket.exists) {
            return (false, false, false, 0, address(0), "Billet inexistant");
        }
        if (ticket.used) {
            return (true, false, true, ticket.eventId, ticket.holder, "Deja utilise");
        }
        return (true, true, false, ticket.eventId, ticket.holder, "Valide");
    }

    /// @notice Marque un billet comme utilise apres admission. Reserve a l'organisateur.
    function useTicket(uint ticketId) public {
        Ticket storage ticket = tickets[ticketId];
        require(ticket.exists, "Billet inexistant");
        require(!ticket.used, "Deja utilise");

        EventItem storage ev = eventsById[ticket.eventId];
        require(msg.sender == ev.organizer, "Reserve a l'organisateur");

        ticket.used = true;
        emit TicketUsed(ticketId, ticket.eventId, ticket.holder);
    }

    function getEvent(uint eventId)
        public
        view
        returns (
            uint id,
            address organizer,
            string memory name,
            string memory location,
            uint date,
            uint price,
            uint totalTickets,
            uint ticketsSold
        )
    {
        EventItem storage ev = eventsById[eventId];
        require(ev.exists, "Evenement introuvable");
        return (
            ev.id,
            ev.organizer,
            ev.name,
            ev.location,
            ev.date,
            ev.price,
            ev.totalTickets,
            ev.ticketsSold
        );
    }

    function getEventCount() public view returns (uint) {
        return nextEventId - 1;
    }

    function getMyTicketIds() public view returns (uint[] memory) {
        return ticketIdsByHolder[msg.sender];
    }

    function getEventTicketIds(uint eventId) public view returns (uint[] memory) {
        require(eventsById[eventId].exists, "Evenement introuvable");
        return ticketIdsByEvent[eventId];
    }
}
