// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/*//////////////////////////////////////////////////////////////
                    Uniswap V2 minimal interfaces
//////////////////////////////////////////////////////////////*/

interface IUniswapV2Factory {
    function createPair(address tokenA, address tokenB) external returns (address pair);
    function getPair(address tokenA, address tokenB) external view returns (address pair);
}

interface IUniswapV2Router02 {
    function factory() external view returns (address);
    function WETH() external view returns (address);

    function addLiquidityETH(
        address token,
        uint256 amountTokenDesired,
        uint256 amountTokenMin,
        uint256 amountETHMin,
        address to,
        uint256 deadline
    ) external payable returns (uint256 amountToken, uint256 amountETH, uint256 liquidity);

    function swapExactTokensForETHSupportingFeeOnTransferTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external;
}

/**
 * @title HOODWOOD ($HWD)
 * @notice Meme tax token for Robinhood Chain (EVM L2, chainId 4663).
 *
 * Tokenomics (agreed spec):
 *   - BUY  (pair -> user): 0% tax. Normal transfer, no friction.
 *   - SELL (user -> pair): 8% tax, split into
 *        * 5% "liquidity" fee -> accumulated in the contract; when it reaches
 *          `swapThreshold`, half is swapped to ETH and paired with the other
 *          half via addLiquidityETH. The resulting LP tokens are sent to the
 *          dead address => liquidity is permanently burned/locked.
 *        * 3% "burn" fee -> burned on the spot (totalSupply decreases).
 *   - Plain wallet-to-wallet transfers: 0% tax.
 *
 * Fair launch: 100% of supply is meant to be added to the LP at deploy and the
 * initial LP burned. There is no team allocation and no way for the owner to
 * pull the pooled liquidity (LP is burned). The owner keeps only lightweight
 * configuration powers (threshold / fee exclusions) and can renounce.
 */
contract HoodwoodToken is ERC20, Ownable {
    /*//////////////////////////////////////////////////////////////
                                CONSTANTS
    //////////////////////////////////////////////////////////////*/

    uint256 public constant TOTAL_SUPPLY = 1_000_000_000 ether; // 1e9 * 1e18
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    uint256 public constant FEE_DENOMINATOR = 10_000;

    // Sell fees in basis points. Buys and plain transfers are always fee-free.
    uint256 public constant SELL_LIQUIDITY_FEE = 500; // 5%  -> auto-LP + burned LP
    uint256 public constant SELL_BURN_FEE = 300; //      3%  -> burned supply
    uint256 public constant SELL_TOTAL_FEE = SELL_LIQUIDITY_FEE + SELL_BURN_FEE; // 8%

    /*//////////////////////////////////////////////////////////////
                                STORAGE
    //////////////////////////////////////////////////////////////*/

    IUniswapV2Router02 public immutable router;
    address public immutable uniswapV2Pair;

    bool public tradingEnabled;
    bool public swapEnabled = true;
    bool private inSwap;

    // 0.05% of supply. Owner-adjustable; per-swap amount is capped to this value.
    uint256 public swapThreshold = 500_000 ether;

    mapping(address => bool) public isExcludedFromFees;
    mapping(address => bool) public automatedMarketMakerPairs;

    /*//////////////////////////////////////////////////////////////
                                EVENTS
    //////////////////////////////////////////////////////////////*/

    event SwapAndLiquify(uint256 tokensSwapped, uint256 ethReceived, uint256 tokensIntoLiquidity, uint256 liquidityBurned);
    event SwapThresholdUpdated(uint256 newThreshold);
    event ExcludedFromFees(address indexed account, bool excluded);
    event AutomatedMarketMakerPairSet(address indexed pair, bool value);
    event TradingEnabled();

    modifier lockSwap() {
        inSwap = true;
        _;
        inSwap = false;
    }

    constructor(address router_) ERC20("Hoodwood", "HWD") Ownable(msg.sender) {
        require(router_ != address(0), "router=0");
        router = IUniswapV2Router02(router_);

        address weth = router.WETH();
        address factory_ = router.factory();
        // Idempotent: reuse an existing pair instead of reverting (PAIR_EXISTS) if one was pre-created.
        address pair = IUniswapV2Factory(factory_).getPair(address(this), weth);
        if (pair == address(0)) {
            pair = IUniswapV2Factory(factory_).createPair(address(this), weth);
        }
        uniswapV2Pair = pair;
        automatedMarketMakerPairs[pair] = true;
        emit AutomatedMarketMakerPairSet(pair, true);

        isExcludedFromFees[msg.sender] = true;
        isExcludedFromFees[address(this)] = true;
        isExcludedFromFees[DEAD] = true;

        _mint(msg.sender, TOTAL_SUPPLY);
    }

    /// @dev Accept ETH from the router when swapping fees to ETH.
    receive() external payable {}

    /*//////////////////////////////////////////////////////////////
                            OWNER CONFIG
    //////////////////////////////////////////////////////////////*/

    /// @notice One-way switch. Called after the initial liquidity is added.
    function enableTrading() external onlyOwner {
        require(!tradingEnabled, "already enabled");
        tradingEnabled = true;
        emit TradingEnabled();
    }

    /// @notice Tune how much accumulated fee triggers auto-LP. Max 1% of supply.
    function setSwapThreshold(uint256 newThreshold) external onlyOwner {
        require(newThreshold > 0 && newThreshold <= TOTAL_SUPPLY / 100, "out of range");
        swapThreshold = newThreshold;
        emit SwapThresholdUpdated(newThreshold);
    }

    /// @notice Emergency kill-switch for the auto-LP routine (fees still taken).
    function setSwapEnabled(bool enabled) external onlyOwner {
        swapEnabled = enabled;
    }

    function excludeFromFees(address account, bool excluded) external onlyOwner {
        isExcludedFromFees[account] = excluded;
        emit ExcludedFromFees(account, excluded);
    }

    /// @notice Register additional AMM pairs (e.g. a future ETH pair on another DEX).
    ///         The primary launch pair cannot be unset.
    function setAutomatedMarketMakerPair(address pair, bool value) external onlyOwner {
        require(pair != uniswapV2Pair, "cannot change main pair");
        automatedMarketMakerPairs[pair] = value;
        emit AutomatedMarketMakerPairSet(pair, value);
    }

    /*//////////////////////////////////////////////////////////////
                            CORE TRANSFER
    //////////////////////////////////////////////////////////////*/

    function _update(address from, address to, uint256 amount) internal override {
        // Mint / burn (0 address) and internal swap transfers skip all fee logic.
        if (from == address(0) || to == address(0) || inSwap) {
            super._update(from, to, amount);
            return;
        }

        // Pre-launch gate: only excluded parties (owner seeding liquidity) may move tokens.
        if (!tradingEnabled) {
            require(isExcludedFromFees[from] || isExcludedFromFees[to], "trading not enabled");
        }

        // Process accumulated liquidity fees on sells, before taking this sell's fee.
        if (
            swapEnabled &&
            !inSwap &&
            automatedMarketMakerPairs[to] && // this transfer is a SELL
            balanceOf(address(this)) >= swapThreshold &&
            !isExcludedFromFees[from]
        ) {
            _swapAndLiquify();
        }

        bool takeFee = !isExcludedFromFees[from] && !isExcludedFromFees[to];

        // Only sells (to == AMM pair) are taxed. Buys and wallet transfers are free.
        if (takeFee && automatedMarketMakerPairs[to]) {
            uint256 liqFee = (amount * SELL_LIQUIDITY_FEE) / FEE_DENOMINATOR;
            uint256 burnFee = (amount * SELL_BURN_FEE) / FEE_DENOMINATOR;
            uint256 sendAmount = amount - liqFee - burnFee;

            if (liqFee > 0) super._update(from, address(this), liqFee);
            if (burnFee > 0) super._update(from, address(0), burnFee); // true burn: supply drops
            super._update(from, to, sendAmount);
        } else {
            super._update(from, to, amount);
        }
    }

    /*//////////////////////////////////////////////////////////////
                            AUTO LIQUIDITY
    //////////////////////////////////////////////////////////////*/

    function _swapAndLiquify() private lockSwap {
        uint256 contractBalance = balanceOf(address(this));
        // Per-swap cap: process at most `swapThreshold` so a backlog is drained in smooth chunks.
        uint256 toProcess = contractBalance > swapThreshold ? swapThreshold : contractBalance;
        if (toProcess == 0) return;

        uint256 half = toProcess / 2;
        uint256 otherHalf = toProcess - half;
        if (half == 0 || otherHalf == 0) return;

        uint256 ethBefore = address(this).balance;

        address[] memory path = new address[](2);
        path[0] = address(this);
        path[1] = router.WETH();

        _approve(address(this), address(router), half);
        // Swallow any router failure: a failed auto-LP round must NEVER revert a user's sell.
        try router.swapExactTokensForETHSupportingFeeOnTransferTokens(half, 0, path, address(this), block.timestamp) {
        } catch {
            return;
        }

        uint256 ethReceived = address(this).balance - ethBefore;
        // Forward the FULL ETH balance (incl. any prior residual) so nothing is stranded.
        uint256 ethForLiquidity = address(this).balance;
        if (ethForLiquidity == 0) return;

        _approve(address(this), address(router), otherHalf);
        try
            router.addLiquidityETH{value: ethForLiquidity}(
                address(this),
                otherHalf,
                0,
                0,
                DEAD, // LP tokens burned => liquidity permanently locked
                block.timestamp
            )
        returns (uint256, uint256, uint256 liquidity) {
            emit SwapAndLiquify(half, ethReceived, otherHalf, liquidity);
        } catch {
            return;
        }
    }
}
