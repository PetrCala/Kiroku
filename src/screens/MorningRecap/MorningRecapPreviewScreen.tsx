import type {StackScreenProps} from '@react-navigation/stack';
import React, {useEffect, useState} from 'react';
import MorningRecap from '@components/MorningRecap';
import RecapLoading from '@components/MorningRecap/RecapLoading';
import useRecapOpening from '@components/MorningRecap/useRecapOpening';
import {
  canPreviewRecap,
  getPreviewNow,
  isPreviewBuild,
} from '@components/MorningRecap/recapPreview';
import useCurrentUserDrinkingSessions from '@hooks/useCurrentUserDrinkingSessions';
import useCurrentUserPreferences from '@hooks/useCurrentUserPreferences';
import useLocalize from '@hooks/useLocalize';
import useOwnDayStartHour from '@hooks/useOwnDayStartHour';
import {getEnvironment} from '@libs/Environment/Environment';
import generatePushID from '@libs/generatePushID';
import {
  checkRecapDrink,
  createDraft,
  getRecapNow,
  planRecap,
  withDrink,
  withoutDrink,
  withStep,
} from '@libs/MorningRecap';
import type {RecapNight} from '@libs/MorningRecap';
import Navigation from '@libs/Navigation/Navigation';
import type {AuthScreensParamList} from '@libs/Navigation/types';
import {getSessionDisplayName} from '@libs/SessionName';
import NotFoundScreen from '@screens/ErrorScreen/NotFoundScreen';
import ROUTES from '@src/ROUTES';
import type SCREENS from '@src/SCREENS';
import MorningRecapFrame from './MorningRecapFrame';
import useRecapDrinks from './useRecapDrinks';
import useRecapExit from './useRecapExit';

type MorningRecapPreviewScreenProps = StackScreenProps<
  AuthScreensParamList,
  typeof SCREENS.RECAP_PREVIEW
>;

const goBack = () => Navigation.goBack(ROUTES.HOME);

/**
 * Whether this build may show it. `undefined` until that's known: the app reads
 * as a store one until then, and "not found" would flash.
 */
function useIsPreviewBuild(): boolean | undefined {
  const [isAllowed, setIsAllowed] = useState<boolean>();
  useEffect(() => {
    let isCurrent = true;
    getEnvironment().then(environment => {
      if (!isCurrent) {
        return;
      }
      setIsAllowed(isPreviewBuild(environment));
    });
    return () => {
      isCurrent = false;
    };
  }, []);
  return isAllowed;
}

function PreviewRecap({night}: {night: RecapNight}) {
  const {preferredLocale} = useLocalize();
  const dayStartHour = useOwnDayStartHour();
  const [now] = useState(() => getPreviewNow(night, getRecapNow()));
  const [draft, setDraft] = useState(() => createDraft(night.id));
  const {exit, close} = useRecapExit();
  const {drinkKeys, drinksToUnits, getDrink} = useRecapDrinks(night);
  const plan = planRecap(night, draft);
  const opening = useRecapOpening({plan, now, shouldPlay: true});
  const leave = () => close(goBack);

  return (
    <MorningRecapFrame
      exit={exit}
      onEscape={leave}
      dawn={opening.dawn}
      label={getSessionDisplayName(night, dayStartHour, preferredLocale)}
      testID={MorningRecapPreviewScreen.displayName}>
      {size =>
        !!plan && (
          <MorningRecap
            isTest
            opening={opening}
            night={night}
            plan={plan}
            draft={draft}
            now={now}
            size={size}
            isLocked={!!exit}
            drinkKeys={drinkKeys}
            drinksToUnits={drinksToUnits}
            onAdd={(question, drinkKey) => {
              const answer = checkRecapDrink(
                night,
                draft,
                drinkKey,
                drinksToUnits,
              );
              if (answer === 'ok') {
                const id = generatePushID();
                setDraft(current =>
                  withDrink(current, {...getDrink(drinkKey), id, question}),
                );
              }
              return answer;
            }}
            onTakeBack={id => setDraft(current => withoutDrink(current, id))}
            onStepChange={step => setDraft(current => withStep(current, step))}
            onSave={leave}
            onClose={leave}
            onOpenSession={leave}
          />
        )
      }
    </MorningRecapFrame>
  );
}

/**
 * "Recap (test)" in a session's menu: the morning recap of any session of the
 * user's, on builds that don't come from a store. The draft lives in here, and
 * nothing is stored or saved.
 */
function MorningRecapPreviewScreen({route}: MorningRecapPreviewScreenProps) {
  const {sessionId} = route.params;
  const {translate} = useLocalize();
  const isAllowed = useIsPreviewBuild();
  const sessions = useCurrentUserDrinkingSessions();
  const preferences = useCurrentUserPreferences();
  const {exit, close} = useRecapExit();

  if (isAllowed === false) {
    return <NotFoundScreen />;
  }
  if (isAllowed === undefined || !sessions || !preferences) {
    return (
      <MorningRecapFrame
        exit={exit}
        onEscape={() => close(goBack)}
        label={translate('morningRecap.lastNight')}
        testID={MorningRecapPreviewScreen.displayName}>
        {() => <RecapLoading onClose={() => close(goBack)} />}
      </MorningRecapFrame>
    );
  }
  const session = sessions[sessionId];
  if (!session || !canPreviewRecap(session)) {
    return <NotFoundScreen />;
  }
  return <PreviewRecap key={sessionId} night={{...session, id: sessionId}} />;
}

MorningRecapPreviewScreen.displayName = 'MorningRecapPreviewScreen';

export default MorningRecapPreviewScreen;
