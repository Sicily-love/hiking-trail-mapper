import type {DialogController} from '../../ui/dialog/controller.ts';
import {buildChangelogDialogModel} from '../../features/localization/changelog.ts';
import {buildStorageDialogModel, type StorageInfoSnapshot} from '../../features/localization/storage-content.ts';

export function createRuntimeInfoDialogs(dependencies: {
  studioDialogs: DialogController;
  getCurrentLang(): 'zh'|'en';
  t(key:string):string;
  trailCount():number;
  storageManager():StorageManager | undefined;
  showToast(message:string):void;
}) {
  const {studioDialogs, getCurrentLang, t, trailCount, storageManager, showToast} = dependencies;
  /* ============ Changelog ============ */

  function showChangelog() {
    return studioDialogs.content(buildChangelogDialogModel(
      getCurrentLang(),
      t('changelog.title'),
      t('changelog.close'),
    ));
  }
  async function showStorageInfo(): Promise<void> {
    const storageApi = storageManager();
    let snapshot:StorageInfoSnapshot = {
      trailCount:trailCount(),
      estimateSupported:Boolean(storageApi && storageApi.estimate),
      persistSupported:Boolean(storageApi && storageApi.persist),
      persisted:false,
    };
    try {
      if(storageApi && storageApi.estimate) {
        const estimate = await storageApi.estimate();
        snapshot = {...snapshot, usedBytes:estimate.usage || 0, quotaBytes:estimate.quota || 0};
      }
      if(storageApi && storageApi.persisted) snapshot.persisted = await storageApi.persisted();
    } catch(error) {
      snapshot = {...snapshot, error:error instanceof Error ? error.message : String(error)};
    }

    const action = await studioDialogs.content(buildStorageDialogModel(getCurrentLang(), snapshot));
    if(action !== 'persist' || !storageApi || !storageApi.persist) return;
    try {
      const persisted = await storageApi.persist();
      if(persisted) {
        showToast(t('storage.persisted'));
        return showStorageInfo();
      }
      await studioDialogs.info({
        title:getCurrentLang() === 'zh' ? '无法持久化存储' : 'Persistent storage unavailable',
        message:getCurrentLang() === 'zh'
          ? '请求被拒绝。部分浏览器需要先将站点加入书签或提高访问频率。'
          : 'The request was denied. Some browsers require bookmarking or repeated site use first.',
      });
    } catch(error) {
      await studioDialogs.info({
        title:getCurrentLang() === 'zh' ? '存储请求失败' : 'Storage request failed',
        message:error instanceof Error ? error.message : String(error),
        danger:true,
      });
    }
  }
  return {showChangelog, showStorageInfo};
}
