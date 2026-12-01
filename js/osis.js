/* ==========================================================================
   SCRIPT KHUSUS OSIS KEDISIPLINAN
   ========================================================================== */
let daftarSiswaOsis = [];
let siswaMapOsis = {};

document.addEventListener('DOMContentLoaded', async () => {
    try {
        const rawUser = localStorage.getItem('smada_user');
        if (rawUser) {
            const user = JSON.parse(rawUser);
            document.getElementById('display-user-name').textContent = user.nama || 'Petugas OSIS';
        }
    } catch (_) {}

    const elTgl = document.getElementById('osis-tanggal');
    if (elTgl) elTgl.value = getTanggalHariIniWIB();

    await muatKelasOsis();
    await muatRiwayatOsis();
});

function getTanggalHariIniWIB() {
    return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jakarta' }).format(new Date());
}

function getWaktuSekarangWIB() {
    return new Date().toLocaleTimeString('id-ID', {
        timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).replace(/\./g, ':');
}

function escapeSqlStr(str) {
    return "'" + String(str ?? '').replace(/'/g, "''") + "'";
}

function escapeHtml(str) {
    return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

async function muatKelasOsis() {
    try {
        // Membaca data siswa (bisa diarahkan ke Supabase jika config.js mendukung)
        const rows = await queryTurso("SELECT nisn, nama, kelas FROM siswa ORDER BY kelas ASC", [], true);
        daftarSiswaOsis = rows || [];

        siswaMapOsis = {};
        daftarSiswaOsis.forEach(s => { siswaMapOsis[s.nisn] = s; });

        const kelasUnik = [...new Set(daftarSiswaOsis.map(s => s.kelas))].sort();
        const elKelas = document.getElementById('osis-kelas');
        
        if (elKelas) {
            elKelas.innerHTML = '<option value="">-- Pilih Kelas --</option>';
            kelasUnik.forEach(k => {
                elKelas.innerHTML += `<option value="${k}">${k}</option>`;
            });
        }
    } catch (err) {
        console.error("Gagal load kelas:", err);
    }
}

window.muatSiswaOsis = function(idKelas, idNisn) {
    const kelas = document.getElementById(idKelas).value;
    const elNisn = document.getElementById(idNisn);
    
    if (!kelas) {
        elNisn.innerHTML = '<option value="">-- Pilih Kelas Dahulu --</option>';
        return;
    }

    const siswaKelas = daftarSiswaOsis.filter(s => s.kelas === kelas);
    elNisn.innerHTML = `<option value="">-- Pilih Siswa --</option>`;
    siswaKelas.forEach(s => {
        elNisn.innerHTML += `<option value="${s.nisn}">${s.nama} (${s.nisn})</option>`;
    });
};

window.simpanPelanggaranOsis = async function() {
    const kelas = document.getElementById('osis-kelas').value;
    const nisn = document.getElementById('osis-nisn').value;
    const tanggal = document.getElementById('osis-tanggal').value;
    const catatan = document.getElementById('osis-catatan').value.trim();

    if (!kelas || !nisn || !catatan) {
        alert("Lengkapi Kelas, Nama Siswa, dan Catatan Pelanggaran!");
        return;
    }

    const user = JSON.parse(localStorage.getItem('smada_user') || '{}');
    // PENANDA PENTING: Nama pelapor diberi prefix [OSIS] agar Guru BK tahu ini laporan OSIS
    const pencatat = `[OSIS] ${user.nama || user.username}`; 
    const waktuLengkap = `${getTanggalHariIniWIB()} ${getWaktuSekarangWIB()}`;
    
    const siswa = siswaMapOsis[nisn] || {};

    try {
        const payload = {
            tanggal: tanggal,
            waktu_input: waktuLengkap,
            nisn: nisn,
            nama_siswa: siswa.nama || '-',
            kelas: kelas,
            catatan_pelanggaran: catatan,
            tindak_lanjut: 'Menunggu Verifikasi BK',
            diinput_oleh: pencatat // Ini yang membedakan inputan OSIS dan Guru
        };

        const colNames = Object.keys(payload).join(', ');
        const colValues = Object.values(payload).map(v => escapeSqlStr(v)).join(', ');

        const sql = `INSERT INTO kedisiplinan (${colNames}) VALUES (${colValues})`;
        await queryTurso(sql, [], true);

        alert("Laporan pelanggaran berhasil dikirim ke Guru BK!");
        document.getElementById('osis-catatan').value = '';
        await muatRiwayatOsis();
    } catch (err) {
        alert("Gagal mengirim laporan: " + err.message);
    }
};

async function muatRiwayatOsis() {
    const tbody = document.getElementById('tabel-osis-body');
    if (!tbody) return;

    const user = JSON.parse(localStorage.getItem('smada_user') || '{}');
    const pencatat = `[OSIS] ${user.nama || user.username}`;

    try {
        // Hanya ambil data yang diinput oleh akun OSIS ini
        const sql = `SELECT * FROM kedisiplinan WHERE diinput_oleh = ${escapeSqlStr(pencatat)} ORDER BY id DESC LIMIT 20`;
        const rows = await queryTurso(sql, [], true);

        if (!rows || rows.length === 0) {
            tbody.innerHTML = `<tr><td colspan="4" class="p-4 text-center text-slate-400">Belum ada riwayat laporan yang Anda buat.</td></tr>`;
            return;
        }

        tbody.innerHTML = rows.map(r => {
            const status = r.tindak_lanjut || 'Menunggu';
            const warnaBadge = status.includes('Menunggu') ? 'bg-amber-100 text-amber-800' : 'bg-green-100 text-green-800';

            return `
                <tr class="hover:bg-slate-50">
                    <td class="p-3 whitespace-nowrap">${escapeHtml(r.tanggal)}</td>
                    <td class="p-3 font-bold text-slate-800">${escapeHtml(r.nama_siswa)}</td>
                    <td class="p-3">${escapeHtml(r.catatan_pelanggaran)}</td>
                    <td class="p-3">
                        <span class="px-2 py-1 rounded text-[10px] font-bold ${warnaBadge}">${escapeHtml(status)}</span>
                    </td>
                </tr>
            `;
        }).join('');
    } catch (err) {
        tbody.innerHTML = `<tr><td colspan="4" class="p-4 text-center text-red-500">Gagal memuat data: ${err.message}</td></tr>`;
    }
}

window.logout = function () {
    localStorage.removeItem('smada_token');
    localStorage.removeItem('smada_user');
    localStorage.removeItem('smada_role');
    window.location.replace('index.html');
};
