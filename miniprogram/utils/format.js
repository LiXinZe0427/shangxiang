function pad(value) {
  return value < 10 ? '0' + value : '' + value;
}

function firstChar(value) {
  const chars = Array.from(String(value === undefined || value === null ? '' : value).trim());
  return chars[0] || '';
}

function charLength(value) {
  return Array.from(String(value === undefined || value === null ? '' : value)).length;
}

function formatDateTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const sameYear = date.getFullYear() === now.getFullYear();
  const sameDay =
    sameYear && date.getMonth() === now.getMonth() && date.getDate() === now.getDate();
  let dayPart;
  if (sameDay) {
    dayPart = '今天';
  } else if (sameYear) {
    dayPart = date.getMonth() + 1 + '月' + date.getDate() + '日';
  } else {
    dayPart = date.getFullYear() + '年' + (date.getMonth() + 1) + '月' + date.getDate() + '日';
  }
  return dayPart + ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes());
}

function formatYearRange(birthYear, deathYear) {
  if (birthYear && deathYear) return birthYear + ' — ' + deathYear;
  if (birthYear) return birthYear + ' 年生';
  if (deathYear) return deathYear + ' 年逝';
  return '';
}

function trimText(value) {
  return String(value === undefined || value === null ? '' : value).replace(/\s+/g, ' ').trim();
}

module.exports = {
  charLength,
  firstChar,
  formatDateTime,
  formatYearRange,
  pad,
  trimText,
};
