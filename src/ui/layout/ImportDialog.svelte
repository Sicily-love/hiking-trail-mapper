<script lang="ts"></script>

<div id="add-trail-modal" class="modal-mask">
      <div class="modal-card">
        <h3 data-i18n="add.title">导入数据</h3>
        <p class="modal-description" data-i18n="add.description">导入轨迹、水系，或恢复项目备份。</p>
        <div id="kml-drop" class="kml-drop-zone">
          <div class="kml-drop-icon" aria-hidden="true">+</div>
          <div data-i18n="add.dropPrimary">选择或拖入 KML / ZIP</div>
          <small data-i18n="add.dropSecondary">可一次选择多个文件</small>
          <input id="kml-file" type="file" accept=".kml,.zip,application/vnd.google-earth.kml+xml,application/zip" multiple hidden>
        </div>
        <div class="project-restore-row">
          <div>
            <b data-i18n="add.projectRestore">恢复完整项目</b>
            <small data-i18n="add.projectRestoreDesc">恢复轨迹、行程与标注</small>
          </div>
          <button id="project-restore-btn" class="btn-mini" type="button" data-i18n="add.projectChoose">选择备份</button>
          <input id="project-file" type="file" accept=".ors-project.json,.json,application/json,application/vnd.outdoor-route-studio.project+json" hidden>
        </div>
        <div id="waterways-import-slot"></div>
        <div id="kml-list" class="kml-file-list"></div>
        <div id="add-status" class="kml-add-status"></div>
        <div class="modal-actions">
          <button class="btn-mini" id="add-cancel" data-i18n="action.close">关闭</button>
        </div>
        <details class="kml-help">
          <summary data-i18n="add.helpTitle">如何导出 KML</summary>
          <div data-i18n="add.helpText">在两步路、六只脚、Strava、Gaia GPS、AllTrails 或 Garmin Connect 中选择导出 KML，再将文件拖入上方区域。</div>
        </details>
      </div>
    </div>
