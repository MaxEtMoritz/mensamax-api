import { load } from 'cheerio';
import makeFetchCookie from 'fetch-cookie';
const fetchCookie = makeFetchCookie(fetch);
// =========
function getCalendarWeek() {
	Date.prototype.getWeek = function () {
		var date = new Date(this.getTime());
		date.setHours(0, 0, 0, 0);
		// Thursday in current week decides the year.
		date.setDate(date.getDate() + 3 - ((date.getDay() + 6) % 7));
		// January 4 is always in week 1.
		var week1 = new Date(date.getFullYear(), 0, 4);
		// Adjust to Thursday in week 1 and count number of weeks from date to week1.
		return (
			1 +
			Math.round(
				((date.getTime() - week1.getTime()) / 86400000 -
					3 +
					((week1.getDay() + 6) % 7)) /
					7
			)
		);
	};
	return new Date().getWeek();
}
// =========
/**
 * Requests the mensaplan from Mensamax.
 * @param {Object} options the request options
 * @param {string} options.p the project
 * @param {string} options.e the institution
 * @param {string} options.provider the provider
 * @param {number} [options.kw=getCalendarWeek()] the calendar week (used to request a specific one or the next one)
 * @param {boolean} [options.auth=false] do a login request (used internally)
 * @param {boolean} [options.nextWeek=false] request the next week
 * @param {string} [options.__EVENTVALIDATION=''] last request state
 * @param {string} [options.__VIEWSTATE=''] last request state
 * @param {string} [options.__VIEWSTATEGENERATOR=''] last request state
 * @returns {Promise<{
 * __EVENTVALIDATION:string,
 * __VIEWSTATE:string,
 * __VIEWSTATEGENERATOR:string,
 * kw:string,
 * data:string
 * }>} html content + previous state of mensaplan
 */
export async function fetchHTML({
	p,
	e,
	provider,
	kw = getCalendarWeek(),
	auth = false,
	nextWeek = false,
	__EVENTVALIDATION = '',
	__VIEWSTATE = '',
	__VIEWSTATEGENERATOR = ''
}) {
	if (!provider) {
		throw new Error('provider not specified.');
	}
	let requestData = undefined;
	let requestMethod = 'GET';
	let url = `https://${provider}/LOGINPLAN.ASPX?p=${encodeURIComponent(p)}&e=${encodeURIComponent(e)}`;
	if (auth === true) {
		requestData = {
			__VIEWSTATE,
			__EVENTVALIDATION,
			__VIEWSTATEGENERATOR,
			btnLogin: ''
		};
		requestMethod = 'POST';
	}
	if (nextWeek) {
		if (!requestData) requestData = {};
		requestData.btnVor = '>';
		requestData.__EVENTARGUMENT = '';
		requestData.__EVENTTARGET = '';
		url = `https://${provider}/mensamax/Wochenplan/WochenplanExtern/WochenPlanExternForm.aspx`;
	}
	//console.debug('requesting', requestMethod, url, requestData, p, e)
	let response = await fetchCookie(url, {
		method: requestMethod,
		headers: {
			'Content-Type': 'application/x-www-form-urlencoded'
		},
		body:
			typeof requestData === 'object'
				? JSON.stringify(requestData)
				: undefined,
		signal: AbortSignal.timeout(30_000)
	});
	let data;
	try {
		data = await response.text();
	} catch {
		if (!response.ok) throw new Error('MensaMax Error ' + response.status);
		else throw new Error('No response text received');
	}
	if (data.includes('Ihre Sitzung ist abgelaufen')) {
		throw new Error(
			'Session expired error. Maybe you tried to fetch in parallel for the same provider???'
		);
	}
	const $ = load(data);
	if ($('#lblHinweis').text() || $('#lblFehler').text())
		throw new Error(
			'MensaMax Error: ' + $('#lblHinweis').text() ||
				$('#lblFehler').text()
		);
	__EVENTVALIDATION = $('#__EVENTVALIDATION').val();
	__VIEWSTATE = $('#__VIEWSTATE').val();
	__VIEWSTATEGENERATOR = $('#__VIEWSTATEGENERATOR').val();
	if (data.includes('btnLogin')) {
		return await fetchHTML({
			p,
			e,
			provider,
			kw,
			auth: true,
			__EVENTVALIDATION,
			__VIEWSTATE,
			__VIEWSTATEGENERATOR
		});
	}
	let kwText = $('#lblWoche').text();
	if (!kwText.match(/\(KW(\d+)\)/))
		throw new Error('MensaMax Error: ' + $('#lblFehler').text());
	kwText = kwText.match(/\(KW(\d+)\)/)[1];
	if (!response.ok) throw new Error(`HTTP Error ${response.status}: ${data}`);
	return {
		__EVENTVALIDATION,
		__VIEWSTATE,
		__VIEWSTATEGENERATOR,
		data,
		kw: kwText
	};
}

/**
 * Request the imprint page from MensaMax
 * @param {string} provider the provider
 * @param {string} p the project
 * @param {string} e the institution
 * @returns html response for the imprint page
 */
export async function fetchImpressum(provider, p, e) {
	const response = await fetchCookie(
		`https://${provider}/ImpressumForm.aspx?projekt=${encodeURIComponent(p)}&einrichtung=${encodeURIComponent(e)}`,
		{ signal: AbortSignal.timeout(30_000) }
	);
	if (response.status != 200)
		throw new Error(`HTTP ${response.status} - ${response.statusText}`);
	return await response.text();
}
