var sw_timer = new easytimer.Timer();

function timer_update() {
    // caneff: plain DOM, so no page loads jQuery (#1313)
    document.getElementById('timer').textContent =
        sw_timer.getTimeValues().toString(['days', 'hours', 'minutes', 'seconds', 'secondTenths']);
}

sw_timer.addEventListener('secondsUpdated', timer_update);
sw_timer.addEventListener('started', timer_update);

sw_timer.addEventListener('reset', function(e) {
    timer_update();
    sw_timer.stop();
});

sw_timer.addEventListener('paused', timer_update);