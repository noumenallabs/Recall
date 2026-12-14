import {Composition} from 'remotion';
import {EndCard} from './scenes/EndCard';

// Scenes are added after the script is agreed. Only the end card exists for now.
export const RecallExplainerComposition = () => {
  return (
    <Composition
      id="RecallExplainer"
      component={RecallExplainer}
      durationInFrames={72 * 30}
      fps={30}
      width={1080}
      height={1920}
    />
  );
};

export const RecallExplainer: React.FC = () => {
  return <EndCard />;
};
