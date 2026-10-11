# EmpiricML 0.2.2 checkpoint fixture

This trusted fixture was generated locally with Python 3.12, the pinned Studio
requirements and EmpiricML 0.2.2 installed in an isolated target directory.
`workspace_test.setup_lab()` and `result(enqueue(lab, config))` created one
XGBoost regression experiment with two folds and RMSE, MAE and MSE. The API
laboratory response and its committed checkpoint were copied here unchanged.
The dataset is the deterministic 80-row synthetic dataset in that test helper.
No user data or credentials are included. The binary is a native pickle checkpoint;
only this repository-owned fixture is loaded by the compatibility test.

The test checks native tables, experiment identity, historical version metadata
and re-checkpointing under the currently installed dependency.
