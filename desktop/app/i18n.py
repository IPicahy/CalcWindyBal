import dearpygui.dearpygui as dpg

TRANSLATIONS_EN = {
    "100 м": "100 m",
    "1км": "1km",
    "<< Сносит ВЛЕВО": "<< Drifts LEFT",
    "\n────────────────────────\n": "\n────────────────────────\n",
    "Азимут (°):": "Azimuth (°):",
    "Азимут на цель (°):": "Target Azimuth (°):",
    "Боковой (Cross):": "Cross:",
    "ВПРАВО →": "RIGHT →",
    "Введите данные выстрела и нажмите одну из кнопок выше.": "Enter shot data and click one of the buttons above.",
    "Введите известный азимут и замерьте по карте — система вычислит погрешность.": "Enter known azimuth and measure on map — the system will calculate offset.",
    "Введите корректное имя профиля!": "Enter a valid profile name!",
    "Ввести": "Load",
    "Ветер (м/с):": "Wind (m/s):",
    "Включить поле 'Общая скорость'": "Enable 'Total Speed' field",
    "Вставить": "Paste",
    "Выберите профиль:": "Select profile:",
    "Выбор цели:": "Target selection:",
    "Вычислить и Сохранить множитель ветра": "Calculate & Save Wind Factor",
    "Дистанция (м):": "Distance (m):",
    "Добавлено!": "Added!",
    "Завал (°):": "Cant (°):",
    "Загрузить цель для калибровки:": "Load target for calibration:",
    "Замер": "Measured",
    "Замер°:": "Meas°:",
    "Значение (MRAD):": "Value (MRAD):",
    "Измерение азимута:\nНажмите кнопку и проведите линию\nна карте в направлении выстрела.": "Azimuth Measurement:\nClick and draw a line on the map\nin the direction of the shot.",
    "Измерение дистанции:\nПроведите линию до цели": "Distance Measurement:\nDraw a line to the target",
    "Измерение завала:\nНажмите кнопку и проведите линию\nвдоль горизонта прицела слева направо.": "Cant Measurement:\nClick and draw a line along the\nscope's horizon from left to right.",
    "Измерить": "Measure",
    "Калибровка азимута:\nПроведите линию по карте в направлении\nизвестного азимута.": "Azimuth Calibration:\nDraw a line on the map towards\nthe known azimuth.",
    "Калибруемый профиль:": "Calibrated Profile:",
    "Копировать": "Copy",
    "Направление ветра (ОТКУДА, °):": "Wind Direction (FROM, °):",
    "Например: 'Вражеский лагерь'": "E.g.: 'Enemy Camp'",
    "Настройте параметры и сохраните профиль.": "Adjust settings and save profile.",
    "Не замерял": "Not measured",
    "Нельзя удалить последний профиль!": "Cannot delete the last profile!",
    "Нет целей": "No targets",
    "ОТКЛОНЕНИЕ ПО ВЕРТИКАЛИ": "VERTICAL DEVIATION",
    "Общая (м/с):": "Total (m/s):",
    "Оставьте поля дистанции пустыми для авто-расчета падения пули.": "Leave distance fields empty to auto-calculate bullet drop.",
    "Откуда (°):": "From (°):",
    "Откуда дует ветер:": "Wind comes from:",
    "Ошибка данных": "Data error",
    "Ошибка: В полях должны быть только цифры!": "Error: Fields must contain numbers only!",
    "ПУЛЮ СДУЛО (Горизонталь)": "BULLET DRIFTED (Horizontal)",
    "Перезаписать": "Overwrite",
    "Перепад высоты (м):": "Elevation Diff (m):",
    "Перепад высоты (м, - ниже / + выше):": "Elevation Diff (m, - lower / + higher):",
    "Погрешность (°):": "Offset (°):",
    "Пометка:": "Note:",
    "Применить": "Apply",
    "Пристрелка:": "Zeroed at:",
    "Профиль оружия:": "Weapon Profile:",
    "Профиль сохранен! (Пустые поля просчитаны)": "Profile saved! (Empty fields calculated)",
    "Прямой (Head):": "Head/Tail:",
    "Рассчитать вынос": "Calculate Holdover",    "Реальный°:": "Real°:",
    "СЛЕВА →": "LEFT →",
    "Скопировано!": "Copied!",
    "Скор. (м/с):": "Spd. (m/s):",
    "Скорость ветра (м/с):": "Wind Speed (m/s):",
    "Скорость сноса (м/с):": "Crosswind Spd (m/s):",
    "Снос (м/с):": "Drift (m/s):",
    "Сносит ВПРАВО >>": "Drifts RIGHT >>",
    "Сохранить профиль": "Save Profile",
    "Список целей (Логи):": "Target List (Logs):",
    "Стереть": "Clear",
    "Стрелок (м):": "Shooter (m):",
    "Таблица поправок прицела (MRAD)": "Scope Adjustment Table (MRAD)",
    "Тактический Калькулятор": "Tactical Calculator",
    "Тип снаряда / Заряд:": "Shell Type / Charge:",
    "Только проверить": "Check Only",
    "Точно удалить? (Нажми еще раз)": "Confirm deletion? (Click again)",
    "Удалить": "Delete",
    "Удалить профиль": "Delete Profile",
    "Уже в списке": "Already in list",
    "Цель (м):": "Target (m):",
    "Эталон 1км:\nПроведите линию длиной 1км на карте": "1km Reference:\nDraw a 1km line on the map",
    "← ВЛЕВО": "← LEFT",
    "← СПРАВА": "← RIGHT",
    "↑ ВЫШЕ": "↑ HIGHER",
    "↑ Встречный (В лицо)": "↑ Headwind (Face)",
    "↓ НИЖЕ": "↓ LOWER",
    "↓ Попутный (В спину)": "↓ Tailwind (Back)",
    "Таблица": "Table",
    "Поверх окон": "Always on top",
    "Д": "D",
    "Калибровка азимута": "Azimuth Calibration",
    "Единицы:": "Units:",

    # Tabs
    "Снайпер": "Sniper",    "Авто-Калибровка": "Auto-Calibration",
    "Редактор оружия": "Weapon Editor",
    
    # Combo box selections
    "Дальномер": "Rangefinder",
    "По карте": "By Map",
    "Метеостанция": "Weather Station",
    "Вектор ветра": "Wind Vector",
    "Боковой": "Crosswind",
    "Одиночка (Сеть выкл)": "Solo (Net off)",
    
    # Editor Tab
    "Название оружия:": "Weapon Name:",
    "v0 (Скорость, м/с):": "v0 (Muzzle Velocity, m/s):",
    "k_drag (Сопротивление):": "k_drag (Drag Coefficient):",
    "wind_factor (Ветер):": "wind_factor (Wind Sensitivity):",
    "Профиль": "Profile",
    "загружен. Пустые поля просчитаны.": "loaded. Empty fields calculated.",

    # Logs
    "Успешно загружено целей:": "Successfully loaded targets:",
    "Угол возвышения (П):": "Elevation Angle (P):",
    "тыс": "mrads",
    "Азимут (прицел):": "Azimuth (sight):",
    "Время полета (прилёт через):": "Flight time (impact in):",
    "Прилёт (по часам):": "Impact (clock):",
    "Снос снаряда:": "Shell drift:",
    "Нет": "None",
    "влево ←": "left ←",
    "вправо →": "right →",
    "м": "m",
    "с": "s",
    "сек": "sec",
    "Пересчет": "Calc",
    "Азимут": "Azimuth",
    "Пристрелка": "Zeroing",
    "Равнина": "Flat",
    "Время полета": "Flight time",
    "Ветер": "Wind",
    "По ветру / Против / Штиль": "Tailwind / Headwind / Calm",
    "Прямого ветра нет": "No head/tail wind",
    "Завал": "Cant",
    "ПОЛОЖЕНИЕ ЦЕЛИ НА СЕТКЕ": "TARGET RETICLE POSITION",
    "Заряд": "Charge",
    "Угол бросания": "Throw Angle",
    "ПОПРАВКА АЗИМУТА НА ВЕТЕР": "WIND AZIMUTH CORRECTION",
    "Левее на": "Left by",
    "Правее на": "Right by",
    "БЕЗ БОКОВОГО СНОСА": "NO CROSSWIND DRIFT",
    "Штиль по фронту": "Calm front",
    "Ветер фронтальный": "Frontal Wind",
    "Ветер боковой": "Crosswind",
    "Справа налево ←": "Right to left ←",
    "Слева направо →": "Left to right →",
    "Уклон вверх": "Incline up",
    "Уклон вниз": "Decline down",
    "Цель ВНИЗ на": "Target DOWN by",
    "Цель ВВЕРХ на": "Target UP by",
    "Цель ВЛЕВО на": "Target LEFT by",
    "Цель ВПРАВО на": "Target RIGHT by",
    "БЕЗ ПАДЕНИЯ (Ноль)": "NO DROP (Zero)",
    "БЕЗ БОКОВОГО СМЕЩЕНИЯ": "NO CROSS DRIFT",
    "ЦЕЛЬ": "TARGET",
    "Пометка": "Note",

    # Tooltips and Tables
    "Название профиля, которое будет отображаться\nв выпадающем списке калькулятора.": "Profile name that will appear\nin the calculator's dropdown list.",
    "Скорость пули. Влияет на время полета и\nавтоматический расчет падения.": "Bullet velocity. Affects flight time and\nautomatic drop calculation.",
    "Сопротивление воздуха. Чем меньше число, тем прямее пуля.": "Air drag. The lower the number, the flatter the trajectory.",
    "Множитель восприимчивости пули к боковому ветру.": "Bullet's sensitivity multiplier to crosswind.",
    "Физическое падение пули (Drop) в MRAD.\nКалькулятору нужны эти данные, чтобы точно знать,\nнасколько проседает пуля, и рассчитать идеальную\nвертикальную поправку прицела для вашей цели.": "Physical bullet drop in MRAD.\nThe calculator needs this data to know exactly\nhow much the bullet drops, to calculate the perfect\nvertical scope adjustment for your target.",
    "Таблица поправок:": "Adjustment Table:",
    "Нет бокового ветра": "No crosswind",
    "Боковой:": "Crosswind:",
    "Заполните все данные": "Fill in all data",
    "Дистанция": "Distance",
    "Падение": "Drop",
    "Снос (ветер)": "Drift (wind)",
    "Скопировать все цели в буфер обмена\nдля передачи напарнику.": "Copy all targets to clipboard\nfor sharing.",
    "Добавить цели из текста в буфере обмена,\nкоторый прислал напарник.": "Add targets from clipboard text\nsent by teammate.",
    "Полностью очистить список ваших целей.": "Clear your target list completely.",
    "Измерить эталон (1 км)\nНарисуйте линию на карте длиной 1 км": "Measure reference (1 km)\nDraw a 1 km line on the map",
    "Задать эталон 1 км на карте": "Set 1 km reference on map",
    "Измерить дистанцию": "Measure distance",
    "Измерение азимута": "Measure azimuth",
    "Учитывается только при замере\nазимута по карте (линейкой).": "Only used when measuring\nazimuth on map (with ruler).",
    "Измерение завала:\nПроведите линию вдоль горизонта\nприцела слева направо.": "Measure cant:\nDraw a line along the scope\nhorizon from left to right.",
    "Замерить азимут по карте для калибровки": "Measure azimuth on map for calibration",
    "Авто": "Auto",
    "Оптимальный заряд:": "Optimal charge:",
    "Заряд:": "Charge:",
    "кольца": "rings",
    "ТЫС": "MRAD",
    "П:": "P:",
    "Аз:": "Az:",
    "м/с": "m/s"
}

CURRENT_LANG = "ru"

# Реестр тегов для перевода: tag -> original_russian_text
_TAG_REGISTRY = {}


def set_lang(lang):
    global CURRENT_LANG
    CURRENT_LANG = lang


def tr(text, lang=None):
    if lang is None:
        lang = CURRENT_LANG
    if lang == "ru":
        return text
    return TRANSLATIONS_EN.get(text, text)


def register_translatable(tag, original_text):
    """Зарегистрировать DPG-элемент для перевода."""
    _TAG_REGISTRY[tag] = original_text


def translate_all(lang=None):
    """Перевести все зарегистрированные элементы."""
    if lang is None:
        lang = CURRENT_LANG
    for tag, orig_text in list(_TAG_REGISTRY.items()):
        try:
            if not dpg.does_item_exist(tag):
                del _TAG_REGISTRY[tag]
                continue
            item_type = dpg.get_item_type(tag)
            translated = tr(orig_text, lang)
            # Текст (mvAppItemType::mvText)
            if "Text" in item_type:
                dpg.set_value(tag, translated)
            # Кнопки, чекбоксы, табы и прочее с label
            else:
                dpg.configure_item(tag, label=translated)
        except Exception:
            pass
