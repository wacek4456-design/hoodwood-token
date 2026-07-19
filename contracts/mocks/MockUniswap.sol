// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

/*
 * Minimal Uniswap-V2 look-alikes so the full buy/sell/tax/auto-LP/LP-burn flow
 * can be unit-tested locally with NO network and NO real ETH. Prices are fake;
 * these mocks only need to (a) not revert and (b) let us assert accounting:
 * fees accumulate, ETH comes back on swap, LP is minted to the dead address.
 */

contract MockWETH is ERC20 {
    constructor() ERC20("Wrapped ETH", "WETH") {}
    function deposit() external payable { _mint(msg.sender, msg.value); }
}

contract MockPair is ERC20 {
    constructor() ERC20("Mock LP", "MLP") {}
    function mint(address to, uint256 amount) external { _mint(to, amount); }
}

contract MockUniswapFactory {
    mapping(address => mapping(address => address)) public getPair;

    function createPair(address a, address b) external returns (address pair) {
        MockPair p = new MockPair();
        pair = address(p);
        getPair[a][b] = pair;
        getPair[b][a] = pair;
    }
}

contract MockUniswapRouter {
    address public immutable factory;
    address public immutable WETH;
    uint256 public rate = 1e12; // ethOut = amountIn / rate  (fake price)
    bool public failSwaps; // test toggle: force the swap to revert

    constructor(address _factory, address _weth) {
        factory = _factory;
        WETH = _weth;
    }

    receive() external payable {}

    function setRate(uint256 r) external { rate = r; }
    function setFailSwaps(bool v) external { failSwaps = v; }

    function swapExactTokensForETHSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256,
        address[] calldata path,
        address to,
        uint256
    ) external {
        require(!failSwaps, "mock swap fail");
        IERC20(path[0]).transferFrom(msg.sender, address(this), amountIn);
        uint256 ethOut = amountIn / rate;
        if (ethOut > address(this).balance) ethOut = address(this).balance;
        (bool ok, ) = to.call{value: ethOut}("");
        require(ok, "mock eth send failed");
    }

    function addLiquidityETH(
        address token,
        uint256 amountTokenDesired,
        uint256,
        uint256,
        address to,
        uint256
    ) external payable returns (uint256, uint256, uint256) {
        IERC20(token).transferFrom(msg.sender, address(this), amountTokenDesired);
        address pair = MockUniswapFactory(factory).getPair(token, WETH);
        uint256 liquidity = amountTokenDesired; // fake LP amount
        MockPair(pair).mint(to, liquidity);
        return (amountTokenDesired, msg.value, liquidity);
    }
}
