% Step MATLAB Plot 自主仿真实例：一阶衰减系统的 Euler 数值仿真。
% 将本文件内容作为 matlab_simulate 的 code，并采集 finalValue、maxError。
dt = 0.001;
t = 0:dt:1;
y = zeros(size(t));
y(1) = 1;
for i = 1:numel(t)-1
  y(i+1) = y(i) - dt*y(i);
end
finalValue = y(end);
maxError = max(abs(y - exp(-t)));
