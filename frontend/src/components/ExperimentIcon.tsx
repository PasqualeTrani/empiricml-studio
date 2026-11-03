import AvgFeatures from '../assets/experiment/AvgFeatures.svg?no-inline';
import Baseline from '../assets/experiment/Baseline.svg?no-inline';
import CatBoost from '../assets/experiment/CatBoost.svg?no-inline';
import CategoryFeature from '../assets/experiment/CategoryFeature.svg?no-inline';
import CategoryModel from '../assets/experiment/CategoryModel.svg?no-inline';
import CategoryTarget from '../assets/experiment/CategoryTarget.svg?no-inline';
import CategoryTransformer from '../assets/experiment/CategoryTransformer.svg?no-inline';
import CubeTarget from '../assets/experiment/CubeTarget.svg?no-inline';
import DecisionTree from '../assets/experiment/DecisionTree.svg?no-inline';
import DummyEncoder from '../assets/experiment/DummyEncoder.svg?no-inline';
import Expm1Features from '../assets/experiment/Expm1Features.svg?no-inline';
import FillNulls from '../assets/experiment/FillNulls.svg?no-inline';
import FrequencyEncoder from '../assets/experiment/FrequencyEncoder.svg?no-inline';
import GenerateLags from '../assets/experiment/GenerateLags.svg?no-inline';
import HistGradientBoosting from '../assets/experiment/HistGradientBoosting.svg?no-inline';
import Identity from '../assets/experiment/Identity.svg?no-inline';
import InteractionFeatures from '../assets/experiment/InteractionFeatures.svg?no-inline';
import InverseFeatures from '../assets/experiment/InverseFeatures.svg?no-inline';
import KMeansCluster from '../assets/experiment/KMeansCluster.svg?no-inline';
import KNN from '../assets/experiment/KNN.svg?no-inline';
import KurtTargetEncoder from '../assets/experiment/KurtTargetEncoder.svg?no-inline';
import LightGBM from '../assets/experiment/LightGBM.svg?no-inline';
import LinearRegression from '../assets/experiment/LinearRegression.svg?no-inline';
import Log1pFeatures from '../assets/experiment/Log1pFeatures.svg?no-inline';
import Log1pTarget from '../assets/experiment/Log1pTarget.svg?no-inline';
import LogisticRegression from '../assets/experiment/LogisticRegression.svg?no-inline';
import MLP from '../assets/experiment/MLP.svg?no-inline';
import MaxFeatures from '../assets/experiment/MaxFeatures.svg?no-inline';
import MaxTargetEncoder from '../assets/experiment/MaxTargetEncoder.svg?no-inline';
import MeanTargetEncoder from '../assets/experiment/MeanTargetEncoder.svg?no-inline';
import MedianFeatures from '../assets/experiment/MedianFeatures.svg?no-inline';
import MedianTargetEncoder from '../assets/experiment/MedianTargetEncoder.svg?no-inline';
import MinFeatures from '../assets/experiment/MinFeatures.svg?no-inline';
import MinMaxScaler from '../assets/experiment/MinMaxScaler.svg?no-inline';
import MinTargetEncoder from '../assets/experiment/MinTargetEncoder.svg?no-inline';
import ModuleFeatures from '../assets/experiment/ModuleFeatures.svg?no-inline';
import OrdinalEncoder from '../assets/experiment/OrdinalEncoder.svg?no-inline';
import OriginalTarget from '../assets/experiment/OriginalTarget.svg?no-inline';
import PCATransformer from '../assets/experiment/PCATransformer.svg?no-inline';
import PowerFeatures from '../assets/experiment/PowerFeatures.svg?no-inline';
import QuantileBinning from '../assets/experiment/QuantileBinning.svg?no-inline';
import RandomForest from '../assets/experiment/RandomForest.svg?no-inline';
import RankFeatures from '../assets/experiment/RankFeatures.svg?no-inline';
import ReciprocalTarget from '../assets/experiment/ReciprocalTarget.svg?no-inline';
import RobustScaler from '../assets/experiment/RobustScaler.svg?no-inline';
import SVM from '../assets/experiment/SVM.svg?no-inline';
import SimpleImputer from '../assets/experiment/SimpleImputer.svg?no-inline';
import SkewTargetEncoder from '../assets/experiment/SkewTargetEncoder.svg?no-inline';
import SqrtTarget from '../assets/experiment/SqrtTarget.svg?no-inline';
import SquareTarget from '../assets/experiment/SquareTarget.svg?no-inline';
import StandardScaler from '../assets/experiment/StandardScaler.svg?no-inline';
import StdFeatures from '../assets/experiment/StdFeatures.svg?no-inline';
import StdTargetEncoder from '../assets/experiment/StdTargetEncoder.svg?no-inline';
import XGBoost from '../assets/experiment/XGBoost.svg?no-inline';

export const experimentIcons: Record<string, string> = {
  AvgFeatures,
  Baseline,
  CatBoost,
  CategoryFeature,
  CategoryModel,
  CategoryTarget,
  CategoryTransformer,
  CubeTarget,
  DecisionTree,
  DummyEncoder,
  Expm1Features,
  FillNulls,
  FrequencyEncoder,
  GenerateLags,
  HistGradientBoosting,
  Identity,
  InteractionFeatures,
  InverseFeatures,
  KMeansCluster,
  KNN,
  KurtTargetEncoder,
  LightGBM,
  LinearRegression,
  Log1pFeatures,
  Log1pTarget,
  LogisticRegression,
  MLP,
  MaxFeatures,
  MaxTargetEncoder,
  MeanTargetEncoder,
  MedianFeatures,
  MedianTargetEncoder,
  MinFeatures,
  MinMaxScaler,
  MinTargetEncoder,
  ModuleFeatures,
  OrdinalEncoder,
  OriginalTarget,
  PCATransformer,
  PowerFeatures,
  QuantileBinning,
  RandomForest,
  RankFeatures,
  ReciprocalTarget,
  RobustScaler,
  SVM,
  SimpleImputer,
  SkewTargetEncoder,
  SqrtTarget,
  SquareTarget,
  StandardScaler,
  StdFeatures,
  StdTargetEncoder,
  XGBoost,
  'Nessuna trasformazione': OriginalTarget,
  'Baseline native': Baseline,
  SVR: SVM,
  SVC: SVM,
};
export function ExperimentIcon({
  name,
  size = 32,
}: {
  name: string;
  size?: number;
}) {
  return (
    <img
      className={`experiment-icon ${name.startsWith('Category') ? '' : 'experiment-text-icon'}`}
      src={experimentIcons[name] || CategoryModel}
      width={size}
      height={size}
      alt=""
      draggable={false}
    />
  );
}
