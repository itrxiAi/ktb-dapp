// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title MultiSigWallet
/// @notice 精简 M-of-N 多签钱包：owner 提交交易，达到阈值后任何人可执行。
///         用于团队/生态代币的多地址分散托管，链上浏览显示为合约持币。
contract MultiSigWallet {
    event Submission(uint256 indexed txId);
    event Confirmation(address indexed owner, uint256 indexed txId);
    event Revocation(address indexed owner, uint256 indexed txId);
    event Execution(uint256 indexed txId);
    event ExecutionFailure(uint256 indexed txId);
    event Deposit(address indexed sender, uint256 value);

    struct Transaction {
        address to;
        uint256 value;
        bytes data;
        bool executed;
    }

    address[] public owners;
    uint256 public required;
    Transaction[] public transactions;
    mapping(uint256 => mapping(address => bool)) public confirmations;
    mapping(address => bool) public isOwner;

    modifier onlyOwner() {
        require(isOwner[msg.sender], 'not owner');
        _;
    }

    modifier txExists(uint256 txId) {
        require(txId < transactions.length, 'tx not exist');
        _;
    }

    modifier notExecuted(uint256 txId) {
        require(!transactions[txId].executed, 'tx executed');
        _;
    }

    constructor(address[] memory _owners, uint256 _required) {
        require(_owners.length > 0, 'no owners');
        require(_required > 0 && _required <= _owners.length, 'bad threshold');
        for (uint256 i = 0; i < _owners.length; i++) {
            address o = _owners[i];
            require(o != address(0), 'zero owner');
            require(!isOwner[o], 'dup owner');
            isOwner[o] = true;
            owners.push(o);
        }
        required = _required;
    }

    receive() external payable {
        emit Deposit(msg.sender, msg.value);
    }

    function submitTransaction(address to, uint256 value, bytes calldata data) external onlyOwner returns (uint256 txId) {
        txId = transactions.length;
        transactions.push(Transaction({ to: to, value: value, data: data, executed: false }));
        emit Submission(txId);
        _confirm(txId);
    }

    function confirmTransaction(uint256 txId) external onlyOwner txExists(txId) notExecuted(txId) {
        _confirm(txId);
    }

    function revokeConfirmation(uint256 txId) external onlyOwner txExists(txId) notExecuted(txId) {
        require(confirmations[txId][msg.sender], 'not confirmed');
        confirmations[txId][msg.sender] = false;
        emit Revocation(msg.sender, txId);
    }

    function executeTransaction(uint256 txId) external txExists(txId) notExecuted(txId) {
        require(getConfirmationCount(txId) >= required, 'not enough confirmations');
        Transaction storage txn = transactions[txId];
        txn.executed = true;
        (bool ok, ) = txn.to.call{ value: txn.value }(txn.data);
        if (ok) {
            emit Execution(txId);
        } else {
            txn.executed = false;
            emit ExecutionFailure(txId);
        }
    }

    function _confirm(uint256 txId) internal {
        require(!confirmations[txId][msg.sender], 'already confirmed');
        confirmations[txId][msg.sender] = true;
        emit Confirmation(msg.sender, txId);
    }

    function getConfirmationCount(uint256 txId) public view returns (uint256 count) {
        for (uint256 i = 0; i < owners.length; i++) {
            if (confirmations[txId][owners[i]]) count++;
        }
    }

    function getOwners() external view returns (address[] memory) {
        return owners;
    }

    function transactionCount() external view returns (uint256) {
        return transactions.length;
    }
}
