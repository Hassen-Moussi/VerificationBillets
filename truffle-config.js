/**
 * Ganache GUI is running locally with these values:
 *   RPC URL     http://127.0.0.1:7545
 *   Chain ID    1337   (enter this in MetaMask)
 *   Network ID  5777   (Truffle reads this from Ganache and saves it in the artifact)
 *
 * `truffle migrate` / `truffle deploy` use the "development" network.
 */

module.exports = {
  networks: {
    development: {
      host: "127.0.0.1",
      port: 7545,
      network_id: "*",
    },
  },

  mocha: {},

  compilers: {
    solc: {
      version: "0.8.19",
    },
  },
};
